import { describe, expect, it } from 'vitest';
import type { Till } from './till-contract';
import {
  NEW_TILL,
  newTillBody,
  newTillSchema,
  settingsBody,
  settingsOf,
  tillSettingsSchema,
} from './till-form';

const VALUES = {
  ...NEW_TILL,
  kind: 'TILL',
  branchId: '22222222-2222-4222-8222-222222222222',
  name: ' Front counter ',
  code: 'till-1',
  cashLimit: '100000',
};
const problems = (over: object, currency: string | null = 'KES') => {
  const parsed = newTillSchema(currency).safeParse({ ...VALUES, ...over });
  return parsed.success ? [] : parsed.error.issues.map(({ path }) => path.join('.'));
};

describe('a new till', () => {
  it('sends the code in capitals and the name without its spaces', () => {
    expect(newTillBody(newTillSchema('KES').parse(VALUES))).toEqual({
      kind: 'TILL',
      branch_id: VALUES.branchId,
      name: 'Front counter',
      code: 'TILL-1',
      cash_limit: '100000',
    });
  });

  it('asks for what is missing, once each', () => {
    expect(problems(NEW_TILL).sort()).toEqual(['branchId', 'code', 'kind', 'name']);
    expect(problems({ cashLimit: '' })).toEqual(['cashLimit']);
  });

  it('lets a vault alone go without a limit', () => {
    expect(problems({ kind: 'VAULT', cashLimit: '' })).toEqual([]);
    expect(problems({ kind: 'VAULT', cashLimit: '0' })).toEqual(['cashLimit']);
  });

  it('refuses a limit the currency has no decimals for, where it is known', () => {
    expect(problems({ cashLimit: '10.005' })).toEqual(['cashLimit']);
    expect(problems({ cashLimit: '10.005' }, null)).toEqual([]);
    expect(problems({ cashLimit: '1,000' }, null)).toEqual(['cashLimit']);
  });

  it('refuses a code the platform would', () => {
    for (const code of ['1TILL', 'A B', 'A'.repeat(21)])
      expect(problems({ code })).toEqual(['code']);
  });
});

describe('the settings of a till', () => {
  it('starts from what is stored, and clears a limit left out', () => {
    const settings = settingsOf({ name: 'Vault', cashLimit: null } as Till);
    expect(settings).toEqual({ name: 'Vault', cashLimit: '' });
    expect(settingsBody(tillSettingsSchema('KES', 'VAULT').parse(settings))).toEqual({
      name: 'Vault',
      cash_limit: null,
    });
    expect(tillSettingsSchema('KES', 'TILL').safeParse(settings).success).toBe(false);
    expect(settingsOf({ name: 'A', cashLimit: '500.500000' } as Till).cashLimit).toBe('500.5');
  });
});
