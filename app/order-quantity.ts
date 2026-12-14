export function parseOrderQuantity(input: string, grouping: number): number | null {
  const text = input.trim();
  if (!/^\d+(?:[,.]\d+)?$/.test(text)) return null;
  const quantity = Number(text.replace(",", "."));
  if (!Number.isFinite(quantity) || quantity > Number.MAX_SAFE_INTEGER) return null;
  const steps = quantity / grouping;
  return Math.abs(steps - Math.round(steps)) <= 1e-9 ? quantity : null;
}
