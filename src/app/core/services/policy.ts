/** A whole number within bounds, for counts typed into forms (beds, ICU). */
export function cleanInt(n: unknown, min = 0, max = 100_000): number {
  const v = Math.round(Number(n));
  if (!Number.isFinite(v)) throw new Error('Enter a whole number.');
  return Math.min(max, Math.max(min, v));
}
