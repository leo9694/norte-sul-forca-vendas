import type { OfflineSnapshot } from "./offline-store";

export function loadedOrderOptions(snapshot: OfflineSnapshot | null, userId: number, sellerId: number, partnerId: number, companyId: number, operation: number) {
  if (snapshot?.seller.userId !== userId || snapshot.seller.sellerId !== sellerId) return null;
  const partner = snapshot.clients.find(row => Number(row.CODPARC) === partnerId && (row.CODVEND == null || Number(row.CODVEND) === sellerId));
  if (!partner) return null;

  const bindings = snapshot.partnerCompanies?.filter(row => Number(row.CODPARC) === partnerId) ?? [];
  const companies = (bindings.length ? bindings : [partner]).map(row => ({
    CODEMP: Number(row.CODEMP || 0),
    NOMEFANTASIA: String(row.NOMEFANTASIA || `Empresa ${row.CODEMP}`),
    GRUPOICMS: row.GRUPOICMS == null ? null : Number(row.GRUPOICMS),
    CODTAB: row.CODTAB == null ? null : Number(row.CODTAB),
  })).filter(row => row.CODEMP > 0);
  const tablesFor = (company: (typeof companies)[number]) => snapshot.tables
    .filter(table => company.CODTAB !== null && Number(table.CODTAB) === company.CODTAB
      && (table.CODEMP == null ? company.CODEMP === 1 : Number(table.CODEMP) === company.CODEMP))
    .map(table => ({ CODEMP: company.CODEMP, CODTAB: Number(table.CODTAB), NOMETAB: String(table.NOMETAB || `Tabela ${table.CODTAB}`) }));
  const selected = companyId ? companies.find(row => row.CODEMP === companyId) : companies.find(row => tablesFor(row).length > 0);
  if (!selected) return null;
  const tables = tablesFor(selected);
  const negotiations = snapshot.negotiations.filter(row => Number(row.CODTIPVENDA) > 0)
    .map(row => ({ CODTIPVENDA: Number(row.CODTIPVENDA), DESCRTIPVENDA: String(row.DESCRTIPVENDA ?? "") }));
  const operations = (snapshot.operations ?? []).filter(row => Number(row.CODTIPOPER) > 0)
    .map(row => ({ CODTIPOPER: Number(row.CODTIPOPER), DESCROPER: String(row.DESCROPER ?? "") }));
  if (!tables.length || !negotiations.length || !operations.some(row => row.CODTIPOPER === operation)) return null;
  return { company: selected.CODEMP, companies, tables, negotiations, operations };
}
