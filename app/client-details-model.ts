import { isOrderBilled } from './order-status.ts';

export type ClientDetailRow = Record<string, string | number | null>;
export type ClientDetails = {
  client: ClientDetailRow;
  contacts: ClientDetailRow[];
  orders: ClientDetailRow[];
  savedAt: number;
};

export function clientOrderHistory(rows: ClientDetailRow[], partnerId: number): ClientDetailRow[] {
  const unique = new Map<number, ClientDetailRow>();
  for (const row of rows) {
    const id = Number(row.NUNOTA);
    if (Number(row.CODPARC) === partnerId && id > 0) unique.set(id, row);
  }
  return [...unique.values()].sort((a, b) => Number(b.NUNOTA) - Number(a.NUNOTA));
}

export function clientDetailDate(value: string | number | null | undefined): string {
  if (!value) return 'Não informada';
  const iso = clientDateKey(value);
  return iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : String(value);
}

function clientDateKey(value: ClientDetailRow[string]): string {
  const text = String(value ?? '').trim();
  const iso = text.match(/^(\d{4}-\d{2}-\d{2})(?=$|[T ])/);
  const local = text.match(/^(\d{2})\/(\d{2})\/(\d{4})(?=$|[ T])/) ?? text.match(/^(\d{2})(\d{2})(\d{4})(?=$|[ T])/);
  const key = iso?.[1] ?? (local ? `${local[3]}-${local[2]}-${local[1]}` : '');
  const time = Date.parse(key);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === key ? key : '';
}

export function filterClientOrderDates(orders: ClientDetailRow[], field: 'DTNEG' | 'DTFAT', from: string, to: string) {
  if (!from && !to) return orders;
  return orders.filter(order => {
    if (field === 'DTFAT' && !isOrderBilled(order)) return false;
    const day = clientDateKey(order[field]);
    return day && (!from || day >= from) && (!to || day <= to);
  });
}
