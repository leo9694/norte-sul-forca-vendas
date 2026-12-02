import type { OfflineSnapshot } from './offline-store';

export function loadedOrderCatalog(snapshot: OfflineSnapshot | null, company: number, table: number) {
  if (!snapshot?.catalogProducts || !snapshot.catalogStock || !snapshot.basePrices ||
      !snapshot.tables.some(row => Number(row.CODEMP) === company && Number(row.CODTAB) === table)) return null;

  const balances = new Map(snapshot.catalogStock.filter(row => Number(row.CODEMP) === company)
    .map(row => [Number(row.CODPROD), Number(row.DISPONIVEL)]));
  const prices = new Map(snapshot.basePrices.filter(row => Number(row.CODEMP) === company && Number(row.CODTAB) === table)
    .map(row => [Number(row.CODPROD), row]));
  const collator = new Intl.Collator('pt-BR');
  return snapshot.catalogProducts.map(product => {
    const code = Number(product.CODPROD), price = prices.get(code);
    return {
      ...product,
      CODPROD: code, DESCRPROD: String(product.DESCRPROD), CODVOL: String(product.CODVOL),
      CODEMP: company, CODTAB: table, CODLOCAL: 1010101, CONTROLE: ' ',
      DISPONIVEL: balances.get(code) ?? 0,
      NUTAB: Number(price?.NUTAB ?? 0), VLRVENDA: Number(price?.VLRVENDA ?? 0),
    };
  }).sort((a, b) => collator.compare(a.DESCRPROD, b.DESCRPROD) || a.CODPROD - b.CODPROD);
}
