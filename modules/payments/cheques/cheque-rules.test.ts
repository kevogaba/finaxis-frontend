import { describe, expect, it } from 'vitest';
import { chequeDetailsSchema } from './cheque-contract';
import { accountPair, chequeBody, chequeSchema } from './cheque-form';
import { parseChequeQuery, receivedChequesApiPath } from './cheque-query';
import { chequeActs, recordChequePath } from './cheque-rules';

const BANK = '5e000000-0000-4000-8000-000000000001';
const CLEARING = '5e000000-0000-4000-8000-000000000002';
const officer = (...codes: string[]) => ({
  userId: 'jane',
  holder: {
    permissions: ['receipt.view', ...codes],
    branchPermissions: Object.fromEntries(['receipt.view', ...codes].map((code) => [code, ['hq']])),
  },
});
const waiting = { status: 'RECEIVED' as const, branchId: 'hq', recordedBy: 'amina' };

describe('what can be said of a cheque', () => {
  it('clears and bounces one that waits, at its own branch', () => {
    const both = officer('receipt.record', 'receipt.approve_reversal');
    expect(chequeActs(waiting, both).acts).toEqual(['clear', 'bounce']);
    expect(chequeActs({ ...waiting, branchId: 'west' }, both).acts).toEqual([]);
    expect(chequeActs(waiting, officer('receipt.record')).acts).toEqual(['clear']);
    expect(chequeActs(waiting, officer()).acts).toEqual([]);
  });

  it('never lets whoever recorded it say that it bounced', () => {
    const { acts, note } = chequeActs(
      { ...waiting, recordedBy: 'jane' },
      officer('receipt.record', 'receipt.approve_reversal'),
    );
    expect(acts).toEqual(['clear']);
    expect(note).toContain('someone else');
  });

  it('leaves a settled one alone', () => {
    const both = officer('receipt.record', 'receipt.approve_reversal');
    for (const status of ['CLEARED', 'BOUNCED'] as const) {
      expect(chequeActs({ ...waiting, status }, both)).toEqual({ acts: [] });
    }
  });
});

describe('the list and the addresses', () => {
  it('asks for members’ cheques alone, and drops what the platform doesn’t take', () => {
    const query = parseChequeQuery(new URLSearchParams('status=ISSUED&branch_id=x&page=1'));
    expect(query).toEqual({ page: 1, size: 20 });
    expect(receivedChequesApiPath({ ...query, status: 'BOUNCED', branchId: BANK })).toBe(
      `/api/v1/cheques?direction=IN&status=BOUNCED&branch_id=${BANK}&page=1&size=20`,
    );
    expect(recordChequePath('id')).toBe('/payments/cheques/new?member=id');
  });

  it('reads the institution’s own cheque as none', () => {
    expect(chequeDetailsSchema.parse({ cheque: { direction: 'OUT' }, drawer: null })).toBeNull();
  });
});

describe('the form', () => {
  const values = {
    ...{ amount: '45,000', chequeNumber: ' 000 184', bankCode: 'kcb 01', drawer: ' ' },
    ...{ chequeDate: '2026-09-03', accounts: accountPair(BANK, CLEARING) },
  };
  const schema = chequeSchema('KES', '2026-09-07');

  it('sends the number and the bank as the platform keeps them', () => {
    expect(chequeBody('member', schema.parse({ ...values, amount: '45000' }))).toEqual({
      ...{ clearing_account_id: CLEARING, bank_account_id: BANK, member_id: 'member' },
      ...{ amount: '45000', cheque_number: '000184', bank_code: 'KCB01' },
      ...{ cheque_date: '03-09-2026', drawer: null },
    });
  });

  it.each([
    ['amount', '0'],
    ['chequeNumber', ''],
    ['chequeNumber', '12-4'],
    ['bankCode', 'A'.repeat(21)],
    ['chequeDate', '2026-09-08'],
    ['chequeDate', '0206-09-01'],
    ['chequeDate', ''],
    ['accounts', BANK],
  ])('refuses %s "%s"', (name, value) => {
    const result = schema.safeParse({ ...values, amount: '10', [name]: value });
    expect(result.error?.issues.map(({ path }) => path[0])).toEqual([name]);
  });
});
