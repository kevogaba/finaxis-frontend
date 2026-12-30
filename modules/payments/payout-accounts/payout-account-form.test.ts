import { describe, expect, it } from 'vitest';
import {
  PAYOUT_ACCOUNT_DEFAULTS,
  payoutAccountBody,
  payoutAccountFormSchema,
  type PayoutAccountValues,
} from './payout-account-form';

const BANK = { channel: 'BANK', holderName: 'Daudi Sample', number: '0110234567', bankCode: '01' };
const PHONE = { channel: 'MOBILE_MONEY', holderName: 'Esther Sample', phone: '+254712000188' };
const check = (values: Partial<PayoutAccountValues>) =>
  payoutAccountFormSchema.safeParse({ ...PAYOUT_ACCOUNT_DEFAULTS, ...values });
const problems = (values: Partial<PayoutAccountValues>) =>
  check(values).error?.issues.map(({ path }) => path.join('.')) ?? [];

describe('where a member is paid', () => {
  it('asks a bank account for its number and the bank’s code', () => {
    expect(problems(BANK)).toEqual([]);
    expect(problems({ ...BANK, number: '', bankCode: '' })).toEqual(['number', 'bankCode']);
    expect(problems({ ...BANK, number: '12', bankCode: '0-1', branchCode: '9 4' })).toEqual([
      'number',
      'bankCode',
      'branchCode',
    ]);
  });

  it('asks mobile money for a phone number, and nothing about a bank', () => {
    expect(problems(PHONE)).toEqual([]);
    expect(problems({ ...PHONE, phone: '' })).toEqual(['phone']);
    expect(problems({ ...PHONE, phone: '0712' })).toEqual(['phone']);
  });

  it('asks for the kind and a name the platform takes', () => {
    expect(problems({ ...BANK, channel: '' })).toEqual(['channel']);
    expect(problems({ ...BANK, holderName: ' ' })).toEqual(['holderName']);
    expect(problems({ ...BANK, holderName: '1st Bank <x>' })).toEqual(['holderName']);
    expect(problems({ ...BANK, holderName: "N'golo & Sons (Kisumu)" })).toEqual([]);
  });

  it('sends only what the chosen kind has', () => {
    const body = (values: Partial<PayoutAccountValues>) => {
      const { data } = check(values);
      return data && payoutAccountBody(data);
    };
    expect(body({ ...BANK, phone: '+254712000188', preferred: 'false' })).toEqual({
      ...{ channel: 'BANK', holder_name: 'Daudi Sample', account: '0110234567' },
      ...{ bank_code: '01', branch_code: null, preferred: false },
    });
    expect(body({ ...PHONE, number: '99', bankCode: '01', branchCode: '094' })).toEqual({
      ...{ channel: 'MOBILE_MONEY', holder_name: 'Esther Sample', account: '+254712000188' },
      ...{ bank_code: null, branch_code: null, preferred: true },
    });
  });
});
