import { describe, expect, it } from 'vitest';
import { blankRow, isAfter, proposeRatesSchemaFor, ratesFromForm } from './rate-form-schema';

const ROW = { currencyCode: 'USD', rateType: 'DAILY', rateDate: '2026-09-04', rate: '129.5' };

function errorsOf(rates: unknown, functional: string | null = 'KES'): Record<string, string> {
  const result = proposeRatesSchemaFor(functional).safeParse({ rates });
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]));
}

describe('proposeRatesSchemaFor', () => {
  it('accepts a batch, trims it and reads currencies in capitals', () => {
    const parsed = proposeRatesSchemaFor('KES').parse({
      rates: [{ ...ROW, currencyCode: ' usd ', rate: ' 129.5 ' }],
    });
    expect(parsed.rates).toEqual([ROW]);
  });

  it.each([
    ['US', 'currencyCode', 'Use a three-letter code, such as USD.'],
    ['', 'currencyCode', 'Use a three-letter code, such as USD.'],
  ])('refuses the currency %o', (value, field, message) => {
    expect(errorsOf([{ ...ROW, [field]: value }])).toEqual({ [`rates.0.${field}`]: message });
  });

  it('refuses the functional currency when it is known', () => {
    expect(errorsOf([{ ...ROW, currencyCode: 'KES' }])).toEqual({
      'rates.0.currencyCode': 'KES is your functional currency, so it needs no rate.',
    });
    expect(errorsOf([{ ...ROW, currencyCode: 'KES' }], null)).toEqual({});
  });

  it.each(['0', '0.0000', '-1', '1,295.5', '1e3', '12345678901', '1.12345678901', ''])(
    'refuses the rate %o',
    (rate) => {
      expect(errorsOf([{ ...ROW, rate }])).toEqual({
        'rates.0.rate':
          'Give a rate above zero, with at most 10 digits on each side of the point and no commas.',
      });
    },
  );

  it('accepts the widest and the smallest rate the platform takes', () => {
    expect(errorsOf([{ ...ROW, rate: '1234567890.1234567891' }])).toEqual({});
    expect(errorsOf([{ ...ROW, rate: '0.0000000001' }])).toEqual({});
  });

  it('refuses a missing type and a day that does not exist', () => {
    expect(errorsOf([{ ...ROW, rateType: '', rateDate: '2026-02-30' }])).toEqual({
      'rates.0.rateType': 'Choose daily or closing.',
      'rates.0.rateDate': 'Choose a date.',
    });
  });

  it('points at the later row when two rows repeat a currency, type and day', () => {
    expect(
      errorsOf([
        ROW,
        { ...ROW, currencyCode: 'EUR' },
        { ...ROW, currencyCode: 'usd', rate: '130' },
      ]),
    ).toEqual({
      'rates.2.currencyCode': 'Rate 1 has the same currency, type and date. Keep one of them.',
    });
    expect(errorsOf([ROW, { ...ROW, rateType: 'CLOSING' }])).toEqual({});
  });

  it('takes 1 to 100 rates', () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, index) => ({
        ...ROW,
        currencyCode: `${String.fromCharCode(65 + Math.floor(index / 26))}${String.fromCharCode(65 + (index % 26))}Z`,
      }));
    expect(errorsOf(many(100))).toEqual({});
    expect(errorsOf(many(101))).toEqual({ rates: 'Propose at most 100 rates at once.' });
    expect(errorsOf([])).toEqual({ rates: 'Add at least one rate.' });
  });
});

describe('ratesFromForm', () => {
  it('reads the rows from the one JSON field the form sends', () => {
    expect(ratesFromForm({ idempotencyKey: 'k', ratesJson: JSON.stringify([ROW]) })).toEqual({
      idempotencyKey: 'k',
      rates: [ROW],
    });
  });

  it('reads a malformed field as no rows, which the schema refuses', () => {
    expect(ratesFromForm({ ratesJson: '{' })).toEqual({ rates: [] });
  });
});

describe('blankRow', () => {
  it('repeats the type and date of the row before it', () => {
    expect(blankRow()).toEqual({ currencyCode: '', rateType: 'DAILY', rateDate: '', rate: '' });
    expect(blankRow({ ...ROW, rateType: 'CLOSING' })).toEqual({
      currencyCode: '',
      rateType: 'CLOSING',
      rateDate: '2026-09-04',
      rate: '',
    });
  });
});

describe('isAfter', () => {
  it('compares calendar days, and says no to a half-typed date', () => {
    expect(isAfter('2026-09-08', '2026-09-07')).toBe(true);
    expect(isAfter('2026-09-07', '2026-09-07')).toBe(false);
    expect(isAfter('', '2026-09-07')).toBe(false);
    expect(isAfter('0002-09-08', '2026-09-07')).toBe(false);
  });
});
