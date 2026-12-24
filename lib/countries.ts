/** A choice in a select: the value sent, and the words shown. */
export interface SelectOption {
  value: string;
  label: string;
}

const REGION_NAMES = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** `Kenya`; the bare code when the runtime has no English name for it, or it isn't a region. */
export function countryName(code: string): string {
  try {
    return REGION_NAMES.of(code) ?? code;
  } catch {
    return code;
  }
}

/** `KE · Kenya`: the code first, like a currency (`KES · Kenyan Shilling`). */
export function countryLabel(code: string): string {
  return `${code} · ${countryName(code)}`;
}

/** Regions `Intl` names that aren't countries to put on an institution. */
const NON_COUNTRIES: ReadonlySet<string> = new Set([
  'XA',
  'XB',
  'ZZ',
  'QO',
  'EU',
  'EZ',
  'UN',
  // Intl names these as regions, but Java's ISO 3166-1 list (the platform's check) does not include them.
  'AC',
  'CP',
  'CQ',
  'DG',
  'EA',
  'IC',
  'TA',
  'XK',
]);

/**
 * Every country the runtime can name, sorted by name (contract §D: `^[A-Z]{2}$`; Intl has no region
 * list). Only canonical codes: `DisplayNames` also names withdrawn aliases (DD, UK, …) as their
 * current country, which would list it twice and let a retired code be stored.
 */
export function countryOptions(): SelectOption[] {
  const options: SelectOption[] = [];
  for (const first of LETTERS) {
    for (const second of LETTERS) {
      const code = `${first}${second}`;
      const name = REGION_NAMES.of(code);
      if (
        name &&
        name !== code &&
        !NON_COUNTRIES.has(code) &&
        Intl.getCanonicalLocales(`und-${code}`)[0] === `und-${code}`
      ) {
        options.push({ value: code, label: name });
      }
    }
  }
  return options.sort((a, b) => a.label.localeCompare(b.label));
}

/** A value the runtime doesn't list (a retired code, an alias) goes first, so that whatever
 * carries it still shows it: amend's stored country, or the directory's Country filter from the URL. */
export function withCurrent(options: SelectOption[], value: string | undefined): SelectOption[] {
  return value && !options.some((option) => option.value === value)
    ? [{ value, label: value }, ...options]
    : options;
}
