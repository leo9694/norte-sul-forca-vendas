import { executeQuery as executePage, requireSession, type SankhyaSession } from "../../_lib/sankhya";
import { priceInheritanceCtes } from "../../_lib/price-inheritance";
import { readAllQueryRows } from "../../_lib/query-pagination";
import { orderBillingFields } from '../../_lib/order-status';
import { loadPromotions } from '../../_lib/promotions';
import { orderPricesSql } from '../../_lib/order-prices';

const executeQuery = (session: SankhyaSession, sql: string) =>
  readAllQueryRows(page => executePage(session, page), sql);

export async function GET(request: Request) {
  try {
    const session = await requireSession(request);
    // Considera os vínculos de todas as empresas de cada cliente, não só a
    // empresa padrão, para manter disponível a venda em outra empresa offline.
    const customerTablesSql = `
      SELECT DISTINCT E.CODEMP, N.CODTAB, N.NOMETAB
        FROM TGFPAR P
        JOIN TGFPAEM E ON E.CODPARC = P.CODPARC
        JOIN TGFNTA N ON N.CODTAB = E.CODTAB
       WHERE P.CLIENTE = 'S'
         AND P.ATIVO = 'S'
         AND P.CODVEND = ${session.sellerId}
         AND N.ATIVO = 'S'
         AND NVL(N.AD_MOBILIDADE, 'N') = 'S'
    `;
    const tables = await executeQuery(session, `${customerTablesSql} ORDER BY CODEMP, NOMETAB, CODTAB`);

    const [clients, partnerCompanies, orders, negotiations, operations, products, productGroups, promotions, basePrices, catalogProducts, catalogStock] = await Promise.all([
      executeQuery(session, `
        SELECT P.CODPARC, P.NOMEPARC, P.RAZAOSOCIAL, P.CGC_CPF AS CGCCPF,
               EN.NOMEEND ENDERECO, P.NUMEND, P.COMPLEMENTO, B.NOMEBAI BAIRRO, P.CEP,
               P.TELEFONE, P.EMAIL, P.IDENTINSCESTAD INSCESTAD, CI.NOMECID, U.UF, P.CODVEND,
               E.CODEMP, E.GRUPOICMS, E.CODTAB,
               NVL((SELECT MAX(C.CODTIPVENDA) KEEP (DENSE_RANK LAST ORDER BY C.NUNOTA)
                      FROM TGFCAB C
                     WHERE C.CODPARC = P.CODPARC
                       AND C.CODTIPOPER = 5
                       AND C.CODVEND = ${session.sellerId}), 53) CODTIPVENDA
          FROM TGFPAR P
          LEFT JOIN TSIEND EN ON EN.CODEND = P.CODEND
          LEFT JOIN TSIBAI B ON B.CODBAI = P.CODBAI
          LEFT JOIN TSICID CI ON CI.CODCID = P.CODCID
          LEFT JOIN TSIUFS U ON U.CODUF = CI.UF
          LEFT JOIN TGFPAEM E ON E.CODPARC = P.CODPARC
            AND E.CODEMP = (
              SELECT MIN(E2.CODEMP) FROM TGFPAEM E2
               WHERE E2.CODPARC = P.CODPARC AND E2.CODTAB IS NOT NULL
            )
         WHERE P.CLIENTE = 'S'
           AND P.ATIVO = 'S'
           AND P.CODVEND = ${session.sellerId}
         ORDER BY P.NOMEPARC, P.CODPARC
      `),
      executeQuery(session, `
        SELECT E.CODPARC, E.CODEMP,
               NVL(EM.NOMEFANTASIA, TO_CHAR(E.CODEMP)) NOMEFANTASIA,
               E.GRUPOICMS, E.CODTAB
          FROM TGFPAR P
          JOIN TGFPAEM E ON E.CODPARC = P.CODPARC
          LEFT JOIN TSIEMP EM ON EM.CODEMP = E.CODEMP
         WHERE P.CLIENTE = 'S'
           AND P.ATIVO = 'S'
           AND P.CODVEND = ${session.sellerId}
           AND E.CODTAB IS NOT NULL
         ORDER BY E.CODPARC, E.CODEMP
      `),
      executeQuery(session, `
        SELECT C.NUNOTA, C.NUMNOTA, C.DTNEG, C.DTENTSAI,
               ${orderBillingFields()},
               C.VLRNOTA,
               C.STATUSNOTA, C.CODTIPOPER, C.PENDENTE, C.CODPARC, P.NOMEPARC
          FROM TGFCAB C
          JOIN TGFPAR P ON P.CODPARC = C.CODPARC
         WHERE C.CODTIPOPER IN (5, 6)
           AND C.TIPMOV = 'P'
           AND C.CODVEND = ${session.sellerId}
         ORDER BY C.NUNOTA DESC
      `),
      executeQuery(session, `
        SELECT V.CODTIPVENDA, V.DESCRTIPVENDA
          FROM TGFTPV V
         WHERE V.ATIVO = 'S'
           AND V.CODTIPVENDA > 0
           AND NVL(V.AD_MOBILIDADE, 'N') = 'S'
           AND V.DHALTER = (
             SELECT MAX(V2.DHALTER)
               FROM TGFTPV V2
              WHERE V2.CODTIPVENDA = V.CODTIPVENDA
           )
         ORDER BY V.DESCRTIPVENDA
      `),
      executeQuery(session, `
        SELECT O.CODTIPOPER, O.DESCROPER
          FROM TGFTOP O
         WHERE O.CODTIPOPER IN (5, 6)
           AND O.TIPMOV = 'P'
           AND O.DHALTER = (
             SELECT MAX(O2.DHALTER) FROM TGFTOP O2
              WHERE O2.CODTIPOPER = O.CODTIPOPER
           )
         ORDER BY O.CODTIPOPER
      `),
      tables.length ? executeQuery(session, `
        WITH ${priceInheritanceCtes()}, TABELAS AS (
          SELECT DISTINCT CODEMP, CODTAB FROM (${customerTablesSql})
        ),
        ESTOQUE AS (
          SELECT CODEMP, CODPROD, CODLOCAL, CONTROLE,
                 MAX(DTFABRICACAO) DTFABRICACAO, MAX(DTVAL) DTVAL,
                 SUM(ESTOQUE) ESTOQUE, SUM(RESERVADO) RESERVADO,
                 SUM(ESTOQUE - RESERVADO) DISPONIVEL
            FROM TGFEST
           WHERE CODEMP IN (SELECT CODEMP FROM TABELAS)
             AND CODLOCAL = 1010101
             AND ATIVO = 'S'
           GROUP BY CODEMP, CODPROD, CODLOCAL, CONTROLE
           HAVING SUM(ESTOQUE - RESERVADO) > 0
        ),
        PRECOS AS (
          SELECT TB.CODEMP, TB.CODTAB, X.CODPROD, NVL(X.CODLOCAL, 0) CODLOCAL,
                 NVL(TRIM(X.CONTROLE), ' ') CONTROLE,
                 X.VLRVENDA * (1 + H.PERCENTUAL / 100) VLRVENDA,
                 T.NUTAB, T.DTVIGOR, H.PRIORIDADE
            FROM TGFEXC X
            JOIN TGFTAB T ON T.NUTAB = X.NUTAB
            JOIN HERANCA_PRECOS H ON H.CODTAB_FONTE = T.CODTAB AND H.CICLO = 'N'
                                 AND (T.NUTAB = H.NUTAB_FONTE OR H.ACEITA_HISTORICO = 'S')
            JOIN TABELAS TB ON TB.CODTAB = H.CODTAB
           WHERE T.DTVIGOR <= TRUNC(SYSDATE)
        ),
        ITENS AS (
          SELECT PR.CODEMP, PR.CODTAB, P.CODPROD, P.DESCRPROD, P.REFERENCIA, P.CODVOL, P.AGRUPMIN,
                 P.CODGRUPOPROD, G.DESCRGRUPOPROD,
                 NVL(TRIM(P.MARCA), 'SEM MARCA') MARCA,
                 E.CODLOCAL, E.CONTROLE, E.DTFABRICACAO, E.DTVAL,
                 E.ESTOQUE, E.RESERVADO, E.DISPONIVEL,
                 PR.NUTAB, PR.VLRVENDA,
                 ROW_NUMBER() OVER (
                   PARTITION BY PR.CODEMP, PR.CODTAB, P.CODPROD, E.CODLOCAL, NVL(TRIM(E.CONTROLE), ' ')
                   ORDER BY PR.PRIORIDADE, PR.DTVIGOR DESC, PR.NUTAB DESC,
                            CASE WHEN PR.CODLOCAL = E.CODLOCAL THEN 1 ELSE 0 END DESC,
                            CASE WHEN PR.CONTROLE = NVL(TRIM(E.CONTROLE), ' ') THEN 1 ELSE 0 END DESC
                 ) RN
            FROM TGFPRO P
            JOIN TGFGRU G ON G.CODGRUPOPROD = P.CODGRUPOPROD
            JOIN ESTOQUE E ON E.CODPROD = P.CODPROD
            JOIN PRECOS PR ON PR.CODEMP = E.CODEMP
                           AND PR.CODPROD = P.CODPROD
                           AND (PR.CODLOCAL = E.CODLOCAL OR PR.CODLOCAL = 0)
                           AND (PR.CONTROLE = NVL(TRIM(E.CONTROLE), ' ') OR PR.CONTROLE = ' ')
           WHERE P.ATIVO = 'S'
             AND P.AD_MOBILIDADE = 'S'
             AND G.ATIVO = 'S'
             AND G.ANALITICO = 'S'
        )
        SELECT CODEMP, CODTAB, CODPROD, DESCRPROD, REFERENCIA, CODVOL, AGRUPMIN, CODGRUPOPROD,
               DESCRGRUPOPROD, MARCA, CODLOCAL, CONTROLE,
               DTFABRICACAO, DTVAL, ESTOQUE, RESERVADO, DISPONIVEL, NUTAB, VLRVENDA
          FROM ITENS
         WHERE RN = 1
           AND VLRVENDA > 0
         ORDER BY CODEMP, CODTAB, DESCRGRUPOPROD, DESCRPROD, CODPROD, CODLOCAL, CONTROLE
      `) : [],
      executeQuery(session, `
        SELECT CODGRUPOPROD, DESCRGRUPOPROD, CODGRUPAI, GRAU, ANALITICO
          FROM TGFGRU
         WHERE ATIVO = 'S'
         ORDER BY GRAU, DESCRGRUPOPROD, CODGRUPOPROD
      `),
      loadPromotions(session),
      tables.length ? executeQuery(session, orderPricesSql(customerTablesSql)) : [],
      tables.length ? executeQuery(session, `
        SELECT P.CODPROD, P.DESCRPROD, P.REFERENCIA, P.CODVOL, P.AGRUPMIN, P.CODGRUPOPROD,
               NVL(TRIM(P.MARCA), 'SEM MARCA') MARCA
          FROM TGFPRO P
         WHERE P.ATIVO = 'S' AND P.AD_MOBILIDADE = 'S'
         ORDER BY P.CODPROD
      `) : [],
      tables.length ? executeQuery(session, `
        SELECT CODEMP, CODPROD, SUM(DISPONIVEL) DISPONIVEL
          FROM (
            SELECT E.CODEMP, E.CODPROD, E.CONTROLE,
                   SUM(E.ESTOQUE - E.RESERVADO) DISPONIVEL
              FROM TGFEST E
              JOIN TGFPRO P ON P.CODPROD = E.CODPROD AND P.ATIVO = 'S' AND P.AD_MOBILIDADE = 'S'
             WHERE E.CODEMP IN (SELECT CODEMP FROM (${customerTablesSql}))
               AND E.CODLOCAL = 1010101 AND E.ATIVO = 'S'
             GROUP BY E.CODEMP, E.CODPROD, E.CONTROLE
             HAVING SUM(E.ESTOQUE - E.RESERVADO) > 0
          )
         GROUP BY CODEMP, CODPROD
         ORDER BY CODEMP, CODPROD
      `) : [],
    ]);

    return Response.json({
      version: 1,
      promotions,
      basePrices,
      catalogProducts,
      catalogStock,
      syncedAt: Date.now(),
      seller: {
        user: session.user,
        userId: session.userId,
        sellerId: session.sellerId,
        sellerName: session.sellerName,
      },
      clients,
      partnerCompanies,
      orders,
      tables,
      negotiations,
      operations,
      products,
      productGroups,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Não foi possível fazer a carga.";
    return Response.json(
      { error: message === "AUTH_REQUIRED" ? "Sessão expirada." : message },
      { status: message === "AUTH_REQUIRED" ? 401 : 500 },
    );
  }
}
