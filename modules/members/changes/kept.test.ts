import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { asKept, keptParties, keptSteps, withKept, type KeptValue } from './kept';

const kept = (over: Partial<KeptValue> = {}): KeptValue => ({
  entry: 'e-1',
  field: 'value',
  label: 'Phone',
  mask: '*********0199',
  as: 'contact',
  ...over,
});

describe('asKept', () => {
  it.each([
    ['contact', '*********0199', '0700 000 199', '+254700000199'],
    ['contact', '*********0199', '+254700000199', '+254700000199'],
    // Stored before numbers were written as E.164: it stays as it is.
    ['contact', '******0199', '0700000199', '0700000199'],
    ['contact', '**********i 4', 'P.O. Box Moi 4', null],
    ['contact', '**********oi 4', 'P.O. Box Moi 4', 'P.O. Box Moi 4'],
    ['number', '****4567', '1123-4567', '11234567'],
    ['number', '****4567', '9994567', null],
    ['code', '*****0417', 'tf/00417 ', null],
    ['code', '****0417', 'tf/00417 ', 'TF/00417'],
    ['email', 'a***@example.com', ' Achieng@Example.com', 'achieng@example.com'],
    ['email', 'a***@example.com', 'baraka@example.com', null],
    ['email', '***@example.com', 'a@example.com', 'a@example.com'],
  ] as const)('%s %s: %s', (as, mask, typed, value) => {
    expect(asKept({ as, mask }, typed, 'KE')).toBe(value);
  });
});

describe('withKept', () => {
  it('takes every hidden value, and none that is not the one on record', () => {
    const schema = withKept(
      z.object({ kept: z.array(z.string()).optional() }),
      [kept(), kept({ as: 'number', mask: '****4567' })],
      'KE',
    );
    expect(schema.parse({ kept: ['0700000199', '11234567'] })).toEqual({
      kept: ['+254700000199', '11234567'],
    });
    const refused = schema.safeParse({ kept: ['', '1234'] });
    expect(refused.error?.issues.map(({ path, message }) => [path.join('.'), message])).toEqual([
      ['kept.0', 'Type it again.'],
      ['kept.1', 'This is not the one on record, ****4567.'],
    ]);
    expect(schema.safeParse({}).success).toBe(false);
  });
});

describe('keptSteps', () => {
  it('keeps one entry’s values together, with at most eight to a step', () => {
    const of = (entry: string, count: number) =>
      Array.from({ length: count }, () => kept({ entry }));
    const steps = keptSteps([...of('a', 3), ...of('b', 3), ...of('c', 3)]);
    expect(steps.map((step) => step.length)).toEqual([6, 3]);
    expect(keptSteps([])).toEqual([]);
  });
});

describe('keptParties', () => {
  const party = (id: string, over = {}) => ({
    id,
    kind: 'NOMINEE',
    fullName: `Person ${id}`,
    relationship: 'Spouse',
    contact: '***1',
    allocationPercent: '50.00',
    dateOfBirth: null,
    guardianName: null,
    guardianContact: null,
    identificationType: null,
    identificationNumber: null,
    ...over,
  });
  it('is what the others hide, and what the form doesn’t show of its own person', () => {
    const parties = [
      party('a', { identificationType: 'NATIONAL_ID', identificationNumber: '****4567' }),
      party('b', { guardianContact: '***2' }),
      party('c', { contact: null }),
    ];
    const names = (list: KeptValue[]) => list.map(({ entry, field }) => `${entry}.${field}`);
    expect(names(keptParties(parties))).toEqual([
      'a.contact',
      'a.identificationNumber',
      'b.contact',
      'b.guardianContact',
    ]);
    expect(names(keptParties(parties, 'a', ['identificationNumber']))).toEqual([
      'a.contact',
      'b.contact',
      'b.guardianContact',
    ]);
    expect(keptParties(parties)[0]?.label).toBe('Contact of Person a (nominee)');
  });
});
