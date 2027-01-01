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

/** The number of fraction digits a decimal string is written with (`10` is 0, `-0.125000` is 6). */
export function fractionDigitsOf(value: string): number {
  return parseAmount(value).scale;
}

/** Building an `Intl.NumberFormat` is slow, and an opening batch converts up to 2,000 lines at once. */
const fractionDigits = new Map<string, number>();

/** The minor-unit digits of a currency (`KES` 2, `UGX` 0), as `Intl` resolves them. */
export function currencyFractionDigits(currencyCode: string): number {
  const known = fractionDigits.get(currencyCode);
  if (known !== undefined) return known;
  const digits =
    new Intl.NumberFormat('en', {
      style: 'currency',
      currency: currencyCode,
    }).resolvedOptions().maximumFractionDigits ?? 2;
  fractionDigits.set(currencyCode, digits);
  return digits;
}

/**
 * Drops trailing zeros past `minimum` fraction digits (`1000.000000` is `1000.00` at 2). The
 * platform stores and returns amounts at scale 6; the zeros carry no value. Never rounds.
 */
export function trimToFractionDigits(value: string, minimum: number): string {
  const point = value.indexOf('.');
  if (point === -1) return value;
  let end = value.length;
  while (end - point - 1 > minimum && value[end - 1] === '0') end -= 1;
  const trimmed = value.slice(0, end);
  return trimmed.endsWith('.') ? trimmed.slice(0, -1) : trimmed;
}

/**
 * Drops trailing zeros past the currency's minor unit (`1000.000000` is `1000.00` for KES). The
 * platform stores and returns amounts at scale 6; the zeros carry no value. Never rounds.
 */
export function trimToMinorUnit(value: string, currencyCode: string): string {
  return trimToFractionDigits(value, currencyFractionDigits(currencyCode));
}

/** Drops every trailing fraction zero (`129.5000000000` is `129.5`, `1.0000000000` is `1`). Value-preserving. */
export function trimTrailingZeros(value: string): string {
  if (!value.includes('.')) return value;
  return value.replace(/0+$/, '').replace(/\.$/, '');
}

/** Basis points as a percentage, exactly: `50` is `0.5`, `10000` is `100`. Takes a whole number's digits. */
export function basisPointsAsPercent(basisPoints: string): string {
  const { units, scale } = parseAmount(basisPoints);
  return trimTrailingZeros(renderUnits(units, scale + 2));
}

/** True when the amount is strictly greater than zero. */
export function isPositiveAmount(value: string): boolean {
  return compareAmounts(value, '0') === 1;
}

/** Subtracts exactly, at the widest input scale (`a - b`). */
export function subtractAmounts(a: string, b: string): string {
  const left = parseAmount(a);
  const right = parseAmount(b);
  const scale = widestScale([left, right]);
  return renderUnits(rescale(left, scale) - rescale(right, scale), scale);
}

/** How many times `by`, which is positive, goes into a total that isn't negative, and what is left. */
export function divideAmounts(total: string, by: string): { times: string; rest: string } {
  const left = parseAmount(total);
  const right = parseAmount(by);
  const scale = widestScale([left, right]);
  const units = rescale(left, scale);
  const divisor = rescale(right, scale);
  return { times: String(units / divisor), rest: renderUnits(units % divisor, scale) };
}

/** Divides and rounds half to even (banker's rounding); the divisor is positive. */
function divideHalfEven(numerator: bigint, divisor: bigint): bigint {
  const negative = numerator < ZERO;
  const magnitude = negative ? -numerator : numerator;
  const quotient = magnitude / divisor;
  const remainder = magnitude % divisor;
  const twice = remainder * BigInt(2);
  const rounded =
    twice > divisor || (twice === divisor && quotient % BigInt(2) === BigInt(1))
      ? quotient + BigInt(1)
      : quotient;
  return negative ? -rounded : rounded;
}

/**
 * Converts an amount at a rate: the exact product, rounded half to even to the functional
 * currency's minor unit (the platform's `MoneyPolicy.roundToMinorUnit`, Assumption 5), or `down` for a
 * limit, which a rounded figure must never pass. Neither may be negative then.
 */
export function convertAmount(
  amount: string,
  rate: string,
  functionalCurrency: string,
  rounding: 'half-even' | 'down' = 'half-even',
): string {
  const left = parseAmount(amount);
  const right = parseAmount(rate);
  const product = left.units * right.units;
  const productScale = left.scale + right.scale;
  const target = currencyFractionDigits(functionalCurrency);
  if (productScale <= target) {
    return renderUnits(product * TEN ** BigInt(target - productScale), target);
  }
  const divisor = TEN ** BigInt(productScale - target);
  return renderUnits(
    rounding === 'down' ? product / divisor : divideHalfEven(product, divisor),
    target,
  );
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
export function formatAmount(
  value: string,
  currencyCode: string,
  locale?: string,
  currencyDisplay: 'symbol' | 'code' = 'symbol',
): string {
  const amount = parseAmount(value);
  const defaults = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currencyCode,
    currencyDisplay,
  });
  const minimum = Math.max(amount.scale, defaults.resolvedOptions().minimumFractionDigits ?? 0);
  const formatter = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: currencyCode,
    currencyDisplay,
    minimumFractionDigits: minimum,
    maximumFractionDigits: minimum,
  });
  const text = renderUnits(amount.units, amount.scale);
  if (!isDecimalLiteral(text)) throw new RangeError('Amount must be a decimal string');
  return formatter.format(text);
}

/** The side a signed amount sits on (debit positive, credit negative); `null` for zero. */
export function signedSide(value: string): 'DEBIT' | 'CREDIT' | null {
  const order = compareAmounts(value, '0');
  if (order === 1) return 'DEBIT';
  if (order === -1) return 'CREDIT';
  return null;
}

/** The magnitude of a decimal amount, its scale kept (`-134215.00` is `134215.00`, `-0.00` is `0.00`). */
export function absoluteAmount(value: string): string {
  parseAmount(value);
  return value.startsWith('-') ? value.slice(1) : value;
}

/** The locale the report figures are grouped in (the app's number formatters read `en-GB`). */
const REPORT_LOCALE = 'en-GB';

/**
 * Formats a decimal amount with grouping and at least two fraction digits. The digits are the wider
 * of the amount's own scale and two, so nothing rounds. Negative zero reads `0.00`.
 */
export function formatDecimal(value: string, locale: string = REPORT_LOCALE): string {
  const amount = parseAmount(value);
  const fraction = Math.max(amount.scale, 2);
  const formatter = new Intl.NumberFormat(locale, {
    minimumFractionDigits: fraction,
    maximumFractionDigits: fraction,
  });
  const text = renderUnits(amount.units, amount.scale);
  if (!isDecimalLiteral(text)) throw new RangeError('Amount must be a decimal string');
  return formatter.format(text);
}

/**
 * A signed figure for display (R9): the magnitude, then " Dr" for a positive or " Cr" for a
 * negative, no suffix for zero. With no currency the magnitude is `formatDecimal`.
 */
export function formatSignedAmount(
  value: string,
  currencyCode: string | null,
  locale: string = REPORT_LOCALE,
): string {
  const magnitude = absoluteAmount(value);
  const text =
    currencyCode === null
      ? formatDecimal(magnitude, locale)
      : formatAmount(magnitude, currencyCode, locale, 'code');
  const side = signedSide(value);
  if (side === null) return text;
  return `${text} ${side === 'DEBIT' ? 'Dr' : 'Cr'}`;
}
