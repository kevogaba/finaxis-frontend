import { formatBusinessDate } from '@/lib/format';
import { formatAmount } from '@/lib/accounting/money';
import type { RegulatoryParameter } from './profile-contract';

/** Shown under the languages: the app has one language and no switcher (ADR 0060 W7). */
export const LANGUAGE_NOTE = 'This application is shown in English.';
export const NO_PARAMETERS = 'This pack version sets no parameters.';
/** The value of a version's open end date. */
export const OPEN_ENDED = 'Open';

const languageNames = new Intl.DisplayNames(['en'], { type: 'language' });
const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });

/**
 * A catalogue key as a label: `min_core_capital_amount` reads "Min core capital amount". The label
 * comes from the key itself, never a lookup by country, so a new key needs no UI change.
 */
export function parameterLabel(key: string): string {
  const words = key.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The locale the parameter figures are grouped in (the app's money formatters read `en-GB`). */
const FIGURE_LOCALE = 'en-GB';

/**
 * A MONEY value (`{"amount": "5000000", "currency": "KES"}`) as its currency code and amount, read
 * from the decimal string through `lib/accounting` (never `Number`). Null when the value is not that
 * shape or its amount is not a decimal, so the caller shows the stored JSON instead.
 */
function formatMoney(value: Record<string, unknown>): string | null {
  const { amount, currency } = value;
  if (typeof amount !== 'string' || typeof currency !== 'string') return null;
  try {
    return formatAmount(amount, currency, FIGURE_LOCALE, 'code');
  } catch {
    return null;
  }
}

/** A parameter's value as the page shows it. A boolean is Yes or No; a MONEY amount is its currency
 * and figure; a list is joined; any other object is compact JSON; a PERCENT gets its sign; anything
 * else is its text. */
export function formatParameterValue(value: unknown, valueType: string): string {
  if (value === null || value === undefined) return 'Not set';
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (valueType === 'MONEY' && typeof value === 'object' && !Array.isArray(value)) {
    const money = formatMoney(value as Record<string, unknown>);
    if (money !== null) return money;
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return 'None';
    return value
      .map((item: unknown) => (typeof item === 'string' ? item : JSON.stringify(item)))
      .join(', ');
  }
  if (typeof value === 'object') return JSON.stringify(value);
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return valueType === 'PERCENT' ? `${text}%` : text;
}

/**
 * A language code by its English name (`sw` reads "Swahili"). An unknown code shows as it is, and so
 * does a malformed one: `Intl.DisplayNames.of` throws a RangeError on it, which must not reach the page.
 */
export function languageName(code: string): string {
  try {
    return languageNames.of(code) ?? code;
  } catch {
    return code;
  }
}

/** A supported language, with the default marked. */
export function languageLabel(code: string, defaultLanguage: string): string {
  const name = languageName(code);
  return code === defaultLanguage ? `${name} (default)` : name;
}

/**
 * A market's English name (`KE` reads "Kenya"). An unknown or malformed code shows as it is, as
 * `languageName` does: `Intl.DisplayNames.of` throws on a malformed one.
 */
export function marketName(code: string): string {
  try {
    return regionNames.of(code) ?? code;
  } catch {
    return code;
  }
}

/** A version's end: "Open" while it has none, otherwise its last day. */
export function versionEndLabel(effectiveTo: string | null): string {
  return effectiveTo === null ? OPEN_ENDED : formatBusinessDate(effectiveTo, 'short');
}

/** The parameters in key order, as a new array (the wire order is the platform's, not the page's). */
export function sortedParameters(
  parameters: readonly RegulatoryParameter[],
): RegulatoryParameter[] {
  return [...parameters].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
