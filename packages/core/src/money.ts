/**
 * Money is stored and moved as integer paise (1 rupee = 100 paise)
 * to avoid floating-point errors. Only format at the edges.
 */

export function rupeesToPaise(rupees: number | string): number {
  const n = typeof rupees === 'string' ? Number(rupees.replace(/[,₹\s]/g, '')) : rupees;
  if (!Number.isFinite(n)) throw new Error(`Invalid amount: ${rupees}`);
  return Math.round(n * 100);
}

export function paiseToRupees(paise: number): number {
  return paise / 100;
}

/** Indian digit grouping: 1250000 → "12,50,000" */
export function groupIndian(intPart: string): string {
  if (intPart.length <= 3) return intPart;
  const last3 = intPart.slice(-3);
  const rest = intPart.slice(0, -3);
  return rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3;
}

/** ₹12,50,000 (drops paise when whole) */
export function formatINR(paise: number, opts: { showPaise?: boolean } = {}): string {
  const negative = paise < 0;
  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const p = abs % 100;
  let out = '₹' + groupIndian(String(rupees));
  if (opts.showPaise || p !== 0) out += '.' + String(p).padStart(2, '0');
  return negative ? '-' + out : out;
}

/** ₹12.5L, ₹1.2Cr, ₹48K, ₹950 */
export function formatINRCompact(paise: number): string {
  const negative = paise < 0;
  const r = Math.abs(paise) / 100;
  const trim = (n: number) => String(Math.round(n * 10) / 10).replace(/\.0$/, '');
  let out: string;
  if (r >= 1e7) out = `₹${trim(r / 1e7)}Cr`;
  else if (r >= 1e5) out = `₹${trim(r / 1e5)}L`;
  else if (r >= 1e3) out = `₹${trim(r / 1e3)}K`;
  else out = `₹${Math.round(r)}`;
  return negative ? '-' + out : out;
}

export function sumPaise(values: Array<number | null | undefined>): number {
  let total = 0;
  for (const v of values) if (typeof v === 'number') total += v;
  return total;
}
