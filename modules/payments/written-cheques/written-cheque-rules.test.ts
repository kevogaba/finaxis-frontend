import { describe, expect, it } from 'vitest';
import type { Payout } from '../payouts/payout-contract';
import { writtenChequeDetailsSchema } from './written-cheque-contract';
import { writeChequeSchema } from './written-cheque-form';
import { parseWrittenChequeQuery, writtenChequesApi } from './written-cheque-query';
import { canWriteOn, writesChequeOf, writtenChequeActs } from './written-cheque-rules';

const holds = (...codes: string[]) => ({
  permissions: codes,
  tenantPermissions: codes,
  branchPermissions: {},
});
const PREPARES = holds('payout.view', 'payout.prepare');
const ALL = holds(
  ...['payout.view', 'payout.prepare', 'payout.approve', 'journal.view', 'journal.reverse'],
);

describe('the cheque of a payout', () => {
  const payout = (over: Partial<Payout> = {}) => ({
    ...{ channel: 'CHEQUE' as const, status: 'APPROVED' as const, batchId: null },
    ...{ branchId: 'hq', ...over },
  });
  it('is written once, for an approved payout by cheque', () => {
    expect(writesChequeOf(payout(), PREPARES)).toBe(true);
    expect(writesChequeOf(payout({ status: 'PENDING' }), PREPARES)).toBe(false);
    expect(writesChequeOf(payout({ status: 'ISSUED' }), PREPARES)).toBe(false);
    expect(writesChequeOf(payout({ channel: 'CASH' }), PREPARES)).toBe(false);
    expect(writesChequeOf(payout(), holds('payout.view'))).toBe(false);
  });

  it('is written on a bank account in use, of its currency, that its branch reaches', () => {
    const on = (over = {}, holder = PREPARES) =>
      canWriteOn(
        {
          ...{ kind: 'BANK', status: 'APPROVED', currencyCode: 'KES', branchId: 'hq' },
          ...over,
        },
        { currencyCode: 'KES', branchId: 'hq' },
        holder,
      );
    expect(on()).toBe(true);
    expect(on({ kind: 'MOBILE_MONEY' })).toBe(false);
    expect(on({ status: 'CLOSED' })).toBe(false);
    expect(on({ currencyCode: 'USD' })).toBe(false);
    expect(on({ branchId: 'west' })).toBe(false);
    const both = holds(
      'payout.view',
      'payout.prepare',
      'journal.view',
      'journal.post_inter_branch',
    );
    expect(on({ branchId: 'west' }, both)).toBe(true);
  });

  it('asks for the number as it is printed', () => {
    const accountId = '5e000000-0000-4000-8000-000000000001';
    expect(writeChequeSchema.parse({ accountId, chequeNumber: ' 000 912a' })).toEqual({
      accountId,
      chequeNumber: '000912A',
    });
    expect(writeChequeSchema.safeParse({ accountId: '', chequeNumber: '1' }).success).toBe(false);
    expect(writeChequeSchema.safeParse({ accountId, chequeNumber: '9-1' }).success).toBe(false);
  });
});

describe('what can be said of a cheque', () => {
  const acts = (
    status: 'ISSUED' | 'PRESENTED' | 'CANCELLED',
    { by = 'peter', holder = ALL } = {},
  ) => writtenChequeActs({ status, branchId: 'hq', recordedBy: by }, { userId: 'jane', holder });

  it('is that the bank paid it, or that it is cancelled', () => {
    expect(acts('ISSUED').acts).toEqual(['present', 'cancel']);
    expect(acts('PRESENTED').acts).toEqual([]);
    expect(acts('CANCELLED').note).toContain('owed the money again');
  });

  it('is never cancelled by who wrote it, nor without the ledger’s permission', () => {
    const own = acts('ISSUED', { by: 'jane' });
    expect(own.acts).toEqual(['present']);
    expect(own.note).toContain('only a colleague');
    expect(acts('ISSUED', { holder: PREPARES }).acts).toEqual(['present']);
    const noLedger = holds('payout.view', 'payout.approve');
    expect(acts('ISSUED', { holder: noLedger }).acts).toEqual([]);
  });
});

describe('reading them', () => {
  it('asks only for the institution’s own', () => {
    const query = parseWrittenChequeQuery(new URLSearchParams('status=BOUNCED&branch_id=x&page=2'));
    expect(query).toEqual({ page: 2, size: 20 });
    expect(writtenChequesApi({ ...query, status: 'ISSUED' })).toBe(
      '/api/v1/cheques?direction=OUT&status=ISSUED&page=2&size=20',
    );
  });

  it('leaves a member’s cheque to its own page', () => {
    expect(writtenChequeDetailsSchema.parse({ cheque: { direction: 'IN' } })).toBeNull();
  });
});
