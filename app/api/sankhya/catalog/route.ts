import { canAnalyzeOtherSellers, queuedSankhyaQuery, requireSession } from '../../_lib/sankhya';
import { readAllQueryRows } from '../../_lib/query-pagination';
import { orderPricesSql } from '../../_lib/order-prices';

const privateHeaders = { 'Cache-Control': 'private, no-store' };

export async function GET(request: Request) {
  try {
    const session = await requireSession(request);
    const read = queuedSankhyaQuery(request.signal);
    const query = (sql: string) => read(session, sql);
    const params = new URL(request.url).searchParams;
    const companiesOnly = !params.has('company') && !params.has('table');
    const company = Number(params.get('company')), table = Number(params.get('table'));
    if (!companiesOnly && (!params.has('company') || !params.has('table') || !params.get('table')?.trim()
      || !Number.isSafeInteger(company) || company <= 0 || !Number.isSafeInteger(table) || table < 0)) {
      return Response.json({ error: 'Selecione uma empresa e uma tabela válidas.' }, { status: 400 });
    }
    const canViewOtherSellers = await canAnalyzeOtherSellers(session, read);
    // Usa o mesmo escopo de carteira dos pedidos. Nenhum cadastro de cliente sai nesta API.
    const scope = `FROM TGFPAR P
      JOIN TGFPAEM E ON E.CODPARC=P.CODPARC
      JOIN TGFNTA N ON N.CODTAB=E.CODTAB
      JOIN TSIEMP EM ON EM.CODEMP=E.CODEMP
      WHERE P.CLIENTE='S' AND P.ATIVO='S'
        AND N.ATIVO='S' AND NVL(N.AD_MOBILIDADE,'N')='S'
        ${canViewOtherSellers
          ? "AND EXISTS (SELECT 1 FROM TGFVEN V WHERE V.CODVEND=P.CODVEND AND V.ATIVO='S' AND V.CODVEND>0)"
          : `AND P.CODVEND=${session.sellerId}`}`;
    if (companiesOnly) {
      const distinct = `SELECT DISTINCT E.CODEMP,E.CODTAB,N.NOMETAB,EM.NOMEFANTASIA ${scope}`;
      const order = 'ORDER BY CODEMP,NOMETAB,CODTAB';
      // The inline count avoids running the same joins twice for the usual small result.
      // Fall back to checked pagination if DbExplorer truncated the response.
      const page = await query(`SELECT O.*, COUNT(*) OVER () CATALOG_TOTAL FROM (${distinct}) O ${order}`);
      const options = !page.length || Number(page[0].CATALOG_TOTAL) === page.length
        ? page.map(({ CATALOG_TOTAL: _total, ...row }) => row)
        : await readAllQueryRows(query, `${distinct} ${order}`);
      return Response.json({ options }, { headers: privateHeaders });
    }
    const [authorized] = await query(`SELECT 1 AUTORIZADO ${scope} AND E.CODEMP=${company} AND E.CODTAB=${table} AND ROWNUM=1`);
    if (!authorized) return Response.json({ error: 'Esta empresa e tabela não estão disponíveis para sua carteira.' }, { status: 403 });
    const sql = orderPricesSql(`SELECT ${company} CODEMP,${table} CODTAB FROM DUAL`, undefined, { company, table });
    const groups = await readAllQueryRows(query, `SELECT CODGRUPOPROD,DESCRGRUPOPROD,CODGRUPAI FROM TGFGRU
      WHERE ATIVO='S' ORDER BY CODGRUPOPROD`);
    const rows = await readAllQueryRows(query, sql);
    return Response.json({ company, table, groups, rows }, { headers: privateHeaders });
  } catch (error) {
    if (error instanceof Error && error.message === 'AUTH_REQUIRED') return Response.json({ error: 'Sessão expirada.' }, { status: 401 });
    return Response.json({ error: 'Não foi possível consultar o catálogo no Sankhya. Tente novamente.' }, { status: 503 });
  }
}
