import { describe, expect, it } from 'vitest';
import { proposeToleranceSchemaFor } from './tolerance-form-schema';

const VALID = { scope: 'default', currencyCode: '', bandBps: '50', maxRateAgeDays: '3' };
const errorsOf = (over: Record<string, string>, functional: string | null = 'KES') => {
  const parsed = proposeToleranceSchemaFor(functional).safeParse({ ...VALID, ...over });
  return parsed.success
    ? {}
    : Object.fromEntries(parsed.error.issues.map((issue) => [issue.path.join('.'), issue.message]));
};

describe('proposeToleranceSchemaFor', () => {
  it('takes the default without a currency, and the platform’s own bounds', () => {
    expect(errorsOf({})).toEqual({});
    expect(errorsOf({ bandBps: '0', maxRateAgeDays: '0' })).toEqual({});
    expect(errorsOf({ bandBps: '10000', maxRateAgeDays: '31' })).toEqual({});
  });

  it.each(['', '10001', '0.5', '-1', '1e3'])('refuses a band of "%s"', (bandBps) => {
    expect(errorsOf({ bandBps })).toEqual({ bandBps: 'Give a whole number from 0 to 10000.' });
  });

  it.each(['', '32', '1.5'])('refuses an age of "%s"', (maxRateAgeDays) => {
    expect(errorsOf({ maxRateAgeDays })).toEqual({
      maxRateAgeDays: 'Give a whole number of days from 0 to 31.',
    });
  });

  it('needs a foreign currency for a currency’s own tolerance', () => {
    const scope = 'currency';
    expect(errorsOf({ scope })).toEqual({ currencyCode: 'Use a three-letter code, such as USD.' });
    expect(errorsOf({ scope, currencyCode: 'kes' })).toEqual({
      currencyCode: 'KES is your functional currency, so it needs no tolerance.',
    });
    expect(errorsOf({ scope, currencyCode: 'kes' }, null)).toEqual({});
    expect(errorsOf({ scope, currencyCode: 'usd' })).toEqual({});
  });
});
