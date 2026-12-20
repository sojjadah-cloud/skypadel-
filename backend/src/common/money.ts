/**
 * Money helpers. All amounts are integers in baisa (1 OMR = 1000 baisa), so arithmetic is exact.
 */
export const BAISA_PER_OMR = 1000;

export function omrToBaisa(omr: string | number): number {
  const s = typeof omr === 'number' ? omr.toFixed(3) : omr.trim();
  if (!/^\d+(\.\d{1,3})?$/.test(s)) throw new Error(`Invalid OMR amount: ${omr}`);
  const [whole, frac = ''] = s.split('.');
  return Number(whole) * BAISA_PER_OMR + Number(frac.padEnd(3, '0'));
}

export function baisaToOmrString(baisa: number): string {
  const sign = baisa < 0 ? '-' : '';
  const abs = Math.abs(baisa);
  return `${sign}${Math.floor(abs / BAISA_PER_OMR)}.${String(abs % BAISA_PER_OMR).padStart(3, '0')}`;
}

/** Percentage discount, rounded down to the whole baisa so the club never over-discounts. */
export function percentOf(amountBaisa: number, percent: number): number {
  return Math.floor((amountBaisa * percent) / 100);
}
