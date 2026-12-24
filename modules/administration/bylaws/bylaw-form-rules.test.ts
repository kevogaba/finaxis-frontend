import { describe, expect, it } from 'vitest';
import {
  bylawFormDefaults,
  bylawFormSchema,
  bylawProposalSchema,
  proposalBody,
  type BylawFormValues,
} from './bylaw-form-rules';

const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const valid: BylawFormValues = {
  effectiveFrom: '2027-01-01',
  entranceFee: '500',
  exitNoticeDays: '60',
  dormancyMonths: '12',
  allowedMemberTypes: ['INDIVIDUAL'],
};

function issuesOf(change: Partial<BylawFormValues>, currency = 'KES'): string[] {
  const result = bylawFormSchema(currency).safeParse({ ...valid, ...change });
  return result.success ? [] : result.error.issues.map((issue) => issue.path.join('.'));
}

describe('by-law form', () => {
  it('accepts a whole version', () => {
    expect(issuesOf({})).toEqual([]);
  });

  it.each(['', '-1', '1.', 'abc', '1e3', '0.001', '1'.repeat(18)])(
    'refuses the fee %j',
    (entranceFee) => {
      expect(issuesOf({ entranceFee })).toEqual(['entranceFee']);
    },
  );

  it.each(['0', '500.5', '500.50', '9'.repeat(17)])('accepts the fee %j', (entranceFee) => {
    expect(issuesOf({ entranceFee })).toEqual([]);
  });

  it('takes the decimals of the currency, and no more', () => {
    expect(issuesOf({ entranceFee: '500.5' }, 'UGX')).toEqual(['entranceFee']);
    expect(issuesOf({ entranceFee: '500' }, 'UGX')).toEqual([]);
    // Trailing zeros carry no value, and the platform strips them.
    expect(issuesOf({ entranceFee: '500.00' }, 'UGX')).toEqual([]);
  });

  it.each(['', '-1', '1.5', '366', 'x'])('refuses the notice %j', (exitNoticeDays) => {
    expect(issuesOf({ exitNoticeDays })).toEqual(['exitNoticeDays']);
  });

  it.each(['0', '365'])('accepts the notice %j', (exitNoticeDays) => {
    expect(issuesOf({ exitNoticeDays })).toEqual([]);
  });

  it.each(['', '0', '121'])('refuses the dormancy %j', (dormancyMonths) => {
    expect(issuesOf({ dormancyMonths })).toEqual(['dormancyMonths']);
  });

  it.each(['1', '120'])('accepts the dormancy %j', (dormancyMonths) => {
    expect(issuesOf({ dormancyMonths })).toEqual([]);
  });

  it('needs a start date and at least one member type', () => {
    expect(issuesOf({ effectiveFrom: '' })).toEqual(['effectiveFrom']);
    expect(issuesOf({ allowedMemberTypes: [] })).toEqual(['allowedMemberTypes']);
  });
});

describe('by-law proposal', () => {
  const sent = { ...valid, allowedMemberTypes: 'GROUP,INDIVIDUAL', currencyCode: 'KES' };

  it('sends every value under its key, with a wire date and whole numbers', () => {
    const parsed = bylawProposalSchema.parse({ ...sent, idempotencyKey: KEY });
    expect(proposalBody(parsed)).toEqual({
      effective_from: '01-01-2027',
      parameters: [
        { parameter_key: 'entrance_fee', value: { amount: '500', currency: 'KES' } },
        { parameter_key: 'exit_notice_days', value: 60 },
        { parameter_key: 'dormancy_months', value: 12 },
        { parameter_key: 'allowed_member_types', value: ['GROUP', 'INDIVIDUAL'] },
      ],
    });
  });

  it.each([
    ['an unknown member type', { allowedMemberTypes: 'INDIVIDUAL,ROBOT' }, 'allowedMemberTypes'],
    ['a repeated member type', { allowedMemberTypes: 'GROUP,GROUP' }, 'allowedMemberTypes'],
    ['no member type', { allowedMemberTypes: '' }, 'allowedMemberTypes'],
    ['a currency that is not a code', { currencyCode: 'kes' }, 'currencyCode'],
    ['a fee past the minor units', { entranceFee: '1.001' }, 'entranceFee'],
  ])('refuses %s', (_case, change, field) => {
    const result = bylawProposalSchema.safeParse({ ...sent, idempotencyKey: KEY, ...change });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path[0]).toBe(field);
  });
});

describe('by-law form defaults', () => {
  it('starts from the approved version, without its start date', () => {
    expect(
      bylawFormDefaults({
        entranceFee: { amount: '500', currency: 'KES' },
        exitNoticeDays: 60,
        dormancyMonths: 12,
        allowedMemberTypes: ['INDIVIDUAL', 'GROUP'],
      }),
    ).toEqual({
      effectiveFrom: '',
      entranceFee: '500',
      exitNoticeDays: '60',
      dormancyMonths: '12',
      allowedMemberTypes: ['INDIVIDUAL', 'GROUP'],
    });
  });

  it('starts empty when no version is approved: a by-law value is never guessed', () => {
    expect(bylawFormDefaults(null)).toEqual({
      effectiveFrom: '',
      entranceFee: '',
      exitNoticeDays: '',
      dormancyMonths: '',
      allowedMemberTypes: [],
    });
  });
});
