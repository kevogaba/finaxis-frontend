import { describe, expect, it } from 'vitest';
import {
  declareFormSchema,
  filledRates,
  ratesFormSchema,
  rateSteps,
  rateValues,
} from './dividend-schemas';

const ORDINARY = '5a000000-0000-4000-8000-000000000001';
const SAVERS = '5a000000-0000-4000-8000-000000000002';
const problems = (rates: Record<string, string>) => {
  const parsed = ratesFormSchema.safeParse({ rates });
  return parsed.success
    ? []
    : parsed.error.issues.map(({ path, message }) => [path.join('.'), message]);
};

describe('the rates of a dividend', () => {
  it('sends the ones filled in, zero included, as they were typed', () => {
    const checked = ratesFormSchema.parse({ rates: { [ORDINARY]: ' 12.5 ', [SAVERS]: '' } });
    // The browser checks it, then the server checks what the browser made of it.
    const again = ratesFormSchema.parse(checked);
    expect(filledRates(again.rates)).toEqual([{ productId: ORDINARY, ratePercent: '12.5' }]);
    expect(filledRates({ [ORDINARY]: '100', [SAVERS]: '0' })).toHaveLength(2);
  });

  it('refuses what is not a percentage, at its own field', () => {
    for (const value of ['100.0001', '101', '1.23456', '-1', '12,5', 'ten']) {
      expect(problems({ [ORDINARY]: '1', [SAVERS]: value })).toEqual([
        [`rates.${SAVERS}`, 'Enter a percentage from 0 to 100, with at most 4 decimals.'],
      ]);
    }
  });

  it('needs one that earns something, said once at the last', () => {
    for (const value of ['', '0', '0.0000']) {
      expect(problems({ [ORDINARY]: value, [SAVERS]: '' })).toEqual([
        [`rates.${SAVERS}`, 'Enter a rate above 0 for at least one product.'],
      ]);
    }
  });

  it('needs a surplus to declare from', () => {
    const parsed = declareFormSchema.safeParse({
      appropriationId: '',
      rates: { [ORDINARY]: '1' },
    });
    expect(parsed.error?.issues[0]?.path).toEqual(['appropriationId']);
  });

  it('holds at most eight fields on a page', () => {
    const sizes = (count: number, others: number) =>
      rateSteps(Array.from({ length: count }), others)?.map(({ length }) => length);
    expect(sizes(8, 0)).toBeUndefined();
    expect(sizes(9, 0)).toEqual([8, 1]);
    expect(sizes(7, 1)).toBeUndefined();
    expect(sizes(8, 1)).toEqual([8]);
    expect(sizes(17, 1)).toEqual([8, 8, 1]);
  });

  it('opens on every product with the rate it has', () => {
    expect(
      rateValues(
        [{ id: ORDINARY }, { id: SAVERS }],
        [{ productId: ORDINARY, ratePercent: '12.5000' }],
      ),
    ).toEqual({ [ORDINARY]: '12.5', [SAVERS]: '' });
  });
});
