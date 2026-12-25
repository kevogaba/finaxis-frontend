import { describe, expect, it } from 'vitest';
import { contactProblem, isPhoneNumber, toE164, withPhoneAsE164 } from './phone';

describe('toE164', () => {
  it('reads a number as dialled in the country given, or with its own + code', () => {
    for (const text of ['0712 000 140', '712000140', '+254 712 000 140', '+254 0712-000-140']) {
      expect(toE164(text, 'KE'), text).toBe('+254712000140');
    }
    expect(toE164('+256 772 123 456', 'KE')).toBe('+256772123456');
    expect(toE164('0772 123 456', 'UG')).toBe('+256772123456');
  });

  it('is null for what cannot be a number, or needs a country nobody gave', () => {
    for (const text of ['', '12', 'call me', '+0712000140', '+1234567890123456', '+254700']) {
      expect(toE164(text, 'KE'), text).toBeNull();
    }
    expect(toE164('0712 000 140')).toBeNull();
    expect(toE164('0712 000 140', '')).toBeNull();
    expect(toE164('0712 000 140', 'ZZ')).toBeNull();
  });

  it('refuses an extension, which E.164 cannot hold', () => {
    expect(toE164('0712 000 140 ext 5', 'KE')).toBeNull();
  });
});

describe('isPhoneNumber', () => {
  it('takes only E.164, of a length and range its country uses', () => {
    expect(isPhoneNumber('+254712000140')).toBe(true);
    expect(isPhoneNumber('+12133734253')).toBe(true);
    for (const value of [
      '0712000140', // no country
      '+254 712 000 140', // not as it is stored
      '+25471200014', // a digit short
      '+254312000140', // no Kenyan number starts with 3
      '+123456789012345',
    ]) {
      expect(isPhoneNumber(value), value).toBe(false);
    }
  });
});

describe('a contact, which may be a phone number, an email address or a postal address', () => {
  it('leaves everything that is not a phone number alone', () => {
    for (const text of ['', 'asha@example.org', 'P.O. Box 40200-00100, Nairobi', '12 Moi Avenue']) {
      expect(contactProblem(text, 'KE'), text).toBeNull();
      expect(withPhoneAsE164(text, 'KE')).toBe(text);
    }
  });

  it('writes a phone number as E.164', () => {
    expect(contactProblem('0700 000 102', 'KE')).toBeNull();
    expect(withPhoneAsE164('0700 000 102', 'KE')).toBe('+254700000102');
    expect(withPhoneAsE164('+254700000102')).toBe('+254700000102');
  });

  it('refuses digits that are no phone number, and a local number without a country', () => {
    expect(contactProblem('0700 000 10', 'KE')).toMatch(/isn't a valid phone number/);
    expect(contactProblem('0700 000 102')).toMatch(/Start it with \+/);
  });
});
