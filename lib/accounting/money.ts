/**
 * Exact decimal money helpers. Amounts are decimal strings (`-?\d+(\.\d+)?`) end to end; each one
 * is parsed to a scaled BigInt (units of 10^-scale), so no floating point is ever involved.
 */

const AMOUNT_PATTERN = /^-?\d+(\.\d+)?$/;
const ZERO = BigInt(0);
const TEN = BigInt(10);

/** A decimal string as `Intl.NumberFormat` accepts it (exact, unlike a JavaScript number). */
function isDecimalLiteral(value: string): value is `${number}` {
  return AMOUNT_PATTERN.test(value);
}

interface ScaledAmount {
  readonly units: bigint;
  readonly scale: number;
}

function parseAmount(value: string): ScaledAmount {
  if (!AMOUNT_PATTERN.test(value)) {
    throw new RangeError('Amount must be a decimal string');
  }
  const negative = value.startsWith('-');
  const body = negative ? value.slice(1) : value;
  const [whole, fraction = ''] = body.split('.');
  const digits = BigInt(`${whole}${fraction}`);
  return { units: negative ? -digits : digits, scale: fraction.length };
}

function rescale(amount: ScaledAmount, scale: number): bigint {
  return amount.units * TEN ** BigInt(scale - amount.scale);
}

function widestScale(amounts: readonly ScaledAmount[]): number {
  return amounts.reduce((widest, amount) => Math.max(widest, amount.scale), 0);
}

function renderUnits(units: bigint, scale: number): string {
  const negative = units < ZERO;
  const magnitude = negative ? -units : units;
  const digits = magnitude.toString().padStart(scale + 1, '0');
  const whole = digits.slice(0, digits.length - scale);
  const fraction = digits.slice(digits.length - scale);
  const text = fraction === '' ? whole : `${whole}.${fraction}`;
  // Zero is never negative: -0.00 renders as 0.00.
  return negative && magnitude !== ZERO ? `-${text}` : text;
}

/** Compares two decimal amounts exactly. Differing scales (`10.5` vs `10.50`) compare equal. */
export function compareAmounts(a: string, b: string): -1 | 0 | 1 {
  const left = parseAmount(a);
  const right = parseAmount(b);
  const scale = Math.max(left.scale, right.scale);
  const x = rescale(left, scale);
  const y = rescale(right, scale);
  if (x < y) return -1;
  if (x > y) return 1;
  return 0;
}

/** Sums decimal amounts exactly, at the widest input scale. Returns `'0'` for no values. */
export function sumAmounts(values: readonly string[]): string {
  if (values.length === 0) return '0';
  const parsed = values.map(parseAmount);
  const scale = widestScale(parsed);
  const total = parsed.reduce((sum, amount) => sum + rescale(amount, scale), ZERO);
  return renderUnits(total, scale);
}

/** True when the debit total equals the credit total exactly. */
export function isBalanced(debits: readonly string[], credits: readonly string[]): boolean {
  return compareAmounts(sumAmounts(debits), sumAmounts(credits)) === 0;
}

/**
 * Formats a decimal amount as a currency for display. Fraction digits are the wider of the
 * amount's own scale and the currency's default, so the rendered digits never round the value.
 *
 * Runtime baseline: Node 26 (`.node-version`, `engines`) and the evergreen browsers that run the
 * client bundle. Every option used here is ES2020-or-older (`style`, `currency`, `currencyDisplay`
 * 'code' | 'symbol', min/max fraction digits), and the decimal string is passed through unchanged,
 * which is Intl.NumberFormat v3 (Chrome 106, Safari 15.4, Firefox 116, Node 19+). No v3-only
 * option (`roundingMode`, `trailingZeroDisplay`) is used, so there is no fallback path; the
 * `money.test.ts` pins the exact-string behaviour.
 */
export function formatAmount(value: string, currencyCode: string, locale?: string): string {
  const amount = parseAmount(value);
  const defaults = new Intl.NumberFormat(locale, { style: 'currency', currency: currencyCode });
  const minimum = Math.max(amount.scale, defaults.resolvedOptions().minimumFractionDigits ?? 0);
  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currencyCode,
    minimumFractionDigits: minimum,
    maximumFractionDigits: minimum,
  });
  const text = renderUnits(amount.units, amount.scale);
  if (!isDecimalLiteral(text)) throw new RangeError('Amount must be a decimal string');
  return formatter.format(text);
}
