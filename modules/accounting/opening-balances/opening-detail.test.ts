import { describe, expect, it } from 'vitest';
import { compareDetail } from './opening-detail';

const total = (branchId: string, amount: string, accounts = 1) => ({
  branchId,
  currencyCode: 'KES',
  amount,
  accounts,
});
const credit = (branchId: string | null, functionalAmount: string) => ({
  branchId,
  side: 'CREDIT' as const,
  functionalAmount,
});

describe('compareDetail', () => {
  it('agrees where the line equals the members, whatever the number of decimals', () => {
    expect(compareDetail([credit('a', '1500.000000')], [total('a', '1500.00', 3)], 'KES')).toEqual([
      {
        branchId: 'a',
        ledger: '1500.00',
        members: '1500.00',
        accounts: 3,
        difference: null,
        membersHigher: false,
      },
    ]);
  });

  it('says how far apart a branch is, and which side is higher', () => {
    const [short, over] = compareDetail(
      [credit('a', '30000'), credit('b', '100')],
      [total('a', '25000'), total('b', '100.50')],
      'KES',
    );
    expect(short).toMatchObject({ difference: '5000', membersHigher: false });
    expect(over).toMatchObject({ difference: '0.50', membersHigher: true });
  });

  it('reads what members owe as a debit', () => {
    const owed = [{ ...credit('a', '180000'), side: 'DEBIT' as const }];
    expect(compareDetail(owed, [total('a', '180000.00')], 'KES', 'DEBIT')).toMatchObject([
      { ledger: '180000', difference: null },
    ]);
    expect(compareDetail(owed, [total('a', '180000.00')], 'KES')).toMatchObject([
      { ledger: '-180000', membersHigher: true },
    ]);
  });

  it('shows a branch that only one side has, the head office included', () => {
    const rows = compareDetail([credit(null, '10')], [total('a', '20')], 'KES');
    expect(rows.map((row) => [row.branchId, row.ledger, row.members, row.difference])).toEqual([
      [null, '10', '0', '10'],
      ['a', '0', '20', '20'],
    ]);
  });

  it('never takes a debit for share capital', () => {
    const line = { branchId: 'a', side: 'DEBIT' as const, functionalAmount: '10' };
    expect(compareDetail([line], [total('a', '10')], 'KES')[0]?.difference).toBe('20');
  });

  it('is exact past what a number can hold', () => {
    const [row] = compareDetail(
      [credit('a', '99999999999999999.01')],
      [total('a', '99999999999999999.02')],
      'KES',
    );
    expect(row?.difference).toBe('0.01');
  });
});
