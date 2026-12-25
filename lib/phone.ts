import {
  isSupportedCountry,
  parsePhoneNumberFromString,
  type CountryCode,
  type PhoneNumber,
} from 'libphonenumber-js';

/** What every phone field says about a number that can't be one. */
export const PHONE_INVALID =
  'Enter a valid phone number. Check the country code and the number of digits.';

/** An ISO country code as the library takes it; none for `''` or one it doesn't know. */
export const phoneCountry = (code: string | undefined): CountryCode | undefined =>
  code && isSupportedCountry(code) ? code : undefined;

/** The number `text` is, dialled from `country` unless it starts with `+`. It is of a length its
 * country uses, which is what the platform checks (`IdentifierNormalisation.phone`). */
export function parsePhone(text: string, country?: string): PhoneNumber | null {
  const number = parsePhoneNumberFromString(text, {
    defaultCountry: phoneCountry(country),
    extract: false,
  });
  // E.164 has nowhere to put an extension.
  return number && !number.ext && number.isPossible() ? number : null;
}

/** `0712 000 140` in Kenya as `+254712000140`; `null` when it can't be a phone number. */
export const toE164 = (text: string, country?: string): string | null =>
  parsePhone(text, country)?.number ?? null;

/** Whether `value` is an E.164 number, written as it is stored, that its country could issue. */
export function isPhoneNumber(value: string): boolean {
  const number = parsePhone(value);
  return number?.number === value && number.isValid();
}

/** Nothing but digits and the marks between them, and too long for a house number. */
const isPhoneLike = (text: string) => /^\+?[0-9 ().-]{7,}$/.test(text.trim());

/** Why a free-text contact is refused: only when it looks like a phone number and isn't one. */
export function contactProblem(text: string, country?: string): string | null {
  return isPhoneLike(text) && !isPhoneNumber(withPhoneAsE164(text, country))
    ? "This isn't a valid phone number. Start it with + and the country code, or put P.O. Box before a postal address."
    : null;
}

/** A free-text contact with a phone number written as E.164, and anything else as it is. */
export const withPhoneAsE164 = (text: string, country?: string): string =>
  (isPhoneLike(text) ? toE164(text, country) : null) ?? text;
