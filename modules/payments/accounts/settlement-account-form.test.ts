import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_DEFAULTS,
  accountBody,
  accountFormSchema,
  settingsFormSchema,
  type AccountFormValues,
} from './settlement-account-form';

const BRANCH = '22222222-2222-4222-8222-222222222222';
const SET = '5f000000-0000-4000-8000-000000000011';
const LAYOUT = '5e000000-0000-4000-8000-000000000001';
const account = (over: Partial<AccountFormValues> = {}): AccountFormValues => ({
  ...ACCOUNT_DEFAULTS,
  name: ' Main ',
  code: 'main_bank',
  kind: 'BANK',
  branchId: BRANCH,
  mappingSetId: SET,
  ...over,
});
const problems = (over: Partial<AccountFormValues>, currency = 'KES') =>
  accountFormSchema(currency)
    .safeParse(account(over))
    .error?.issues.map(({ path, message }) => [path[0], message]) ?? [];

describe('the account form', () => {
  it('sends what was filled in, and nothing for what was left out', () => {
    expect(accountBody(accountFormSchema('KES').parse(account()))).toEqual({
      name: 'Main',
      code: 'MAIN_BANK',
      kind: 'BANK',
      branch_id: BRANCH,
      mapping_set_id: SET,
      provider_code: null,
      account_number: null,
      statement_expected: false,
      statement_profile_id: null,
      payout_profile_id: null,
      float_minimum: null,
      float_maximum: null,
    });
  });

  it('asks for the choices nobody made', () => {
    expect(problems(ACCOUNT_DEFAULTS).map(([name]) => name)).toEqual([
      'name',
      'code',
      'kind',
      'branchId',
      'mappingSetId',
    ]);
  });

  it('checks the code and the account number as the platform does', () => {
    expect(problems({ code: '1bank' })).toHaveLength(1);
    expect(problems({ accountNumber: '123' })).toHaveLength(1);
    expect(problems({ accountNumber: '-1234' })).toHaveLength(1);
    expect(problems({ accountNumber: '0123 4567/89-A' })).toEqual([]);
  });

  it('expects a statement only with a layout for it', () => {
    expect(problems({ statementExpected: 'true' })).toEqual([
      ['statementLayoutId', 'Choose the layout of the statements you expect.'],
    ]);
    expect(problems({ statementExpected: 'true', statementLayoutId: LAYOUT })).toEqual([]);
  });

  it('holds the limits to the currency and to their order', () => {
    expect(problems({ floatMinimum: '1,000' })).toHaveLength(1);
    expect(problems({ floatMinimum: '10.005' })).toEqual([
      ['floatMinimum', 'Use at most 2 decimals for KES.'],
    ]);
    expect(problems({ floatMinimum: '10.5' }, 'UGX')).toEqual([
      ['floatMinimum', 'UGX has no decimals. Enter a whole amount.'],
    ]);
    expect(problems({ floatMinimum: '900', floatMaximum: '1000' })).toEqual([]);
    expect(problems({ floatMinimum: '1000', floatMaximum: '900' })).toHaveLength(1);
  });

  it('checks the settings of an account in use the same way', () => {
    const settings = { ...ACCOUNT_DEFAULTS, name: 'Main', floatMinimum: '2', floatMaximum: '1' };
    expect(settingsFormSchema('KES').safeParse(settings).success).toBe(false);
    expect(settingsFormSchema('KES').safeParse({ ...settings, floatMaximum: '2' }).success).toBe(
      true,
    );
  });
});
