import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { parseUndoQuery, undoListApiPath } from './undo-query';
import { undoActs, undoLabel } from './undo-rules';

const ME = 'me';
const THEM = 'them';
const BRANCH = 'branch';
const holding = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
});
const ASK = 'receipt.request_reversal';
const DECIDE = 'receipt.approve_reversal';
const BOTH = holding('receipt.view', ASK, DECIDE, 'journal.view', 'journal.reverse');
const receipt = { status: 'ALLOCATED' as const, branchId: BRANCH, recordedBy: THEM };
const caller = {
  ...{ userId: ME, holder: BOTH, request: null, secondPerson: 'on' as const },
  tillClosed: false,
};
const waiting = (requestedBy: string) => ({ status: 'PENDING' as const, requestedBy });

describe('asking to undo a receipt', () => {
  it.each([
    ['ALLOCATED', ['ask']],
    ['IN_SUSPENSE', ['ask']],
    ['SPLIT', ['ask']],
    ['UNCLEARED', []],
    ['BOUNCED', []],
    ['REVERSED', []],
  ] as const)('a receipt that is %s', (status, acts) => {
    expect(undoActs({ ...receipt, status }, caller).acts).toEqual(acts);
  });

  it('needs the permission at the receipt’s branch, and a till that is still open', () => {
    expect(undoActs(receipt, { ...caller, holder: holding('receipt.view') }).acts).toEqual([]);
    expect(undoActs(receipt, { ...caller, tillClosed: true }).acts).toEqual([]);
  });

  it('is possible again once a request was rejected or withdrawn', () => {
    const request = { status: 'REJECTED' as const, requestedBy: THEM };
    expect(undoActs(receipt, { ...caller, request }).acts).toEqual(['ask']);
  });
});

describe('deciding a request', () => {
  it('is a colleague’s', () => {
    expect(undoActs(receipt, { ...caller, request: waiting(THEM) })).toMatchObject({
      acts: ['approve', 'reject'],
      note: expect.stringMatching(/until a second person approves\.$/) as string,
    });
  });

  it('is never an approval by who recorded the receipt, whatever the setting', () => {
    const mine = { ...receipt, recordedBy: ME };
    expect(undoActs(mine, { ...caller, request: waiting(THEM) })).toMatchObject({
      acts: ['reject'],
      note: expect.stringMatching(/You recorded it, so a colleague must approve/) as string,
    });
    expect(undoActs(mine, { ...caller, request: waiting(ME), secondPerson: 'off' }).acts).toEqual([
      'withdraw',
    ]);
  });

  it('is an approval only for who may reverse journals', () => {
    const holder = holding('receipt.view', DECIDE);
    expect(undoActs(receipt, { ...caller, holder, request: waiting(THEM) }).acts).toEqual([
      'reject',
    ]);
  });

  it('is theirs who asked only where the second person is switched off, or that isn’t known', () => {
    const acts = (secondPerson: 'on' | 'off' | 'unknown') =>
      undoActs(receipt, { ...caller, request: waiting(ME), secondPerson }).acts;
    expect(acts('on')).toEqual(['withdraw']);
    expect(acts('off')).toEqual(['approve', 'withdraw']);
    expect(acts('unknown')).toEqual(['approve', 'withdraw']);
  });

  it('can only end the request once the till has closed', () => {
    const closed = { ...caller, tillClosed: true };
    expect(undoActs(receipt, { ...closed, request: waiting(THEM) })).toMatchObject({
      acts: ['reject'],
      note: expect.stringMatching(/closed its day/) as string,
    });
    expect(undoActs(receipt, { ...closed, request: waiting(ME) }).acts).toEqual(['withdraw']);
  });
});

it('says when the money stayed as unidentified money', () => {
  expect(undoLabel({ status: 'APPROVED', outcome: 'REVERSED' })).toBe('Undone');
  expect(undoLabel({ status: 'APPROVED', outcome: 'TO_SUSPENSE' })).toBe(
    'Moved to unidentified money',
  );
});

it('sends a status the platform knows, and one receipt’s requests', () => {
  const query = parseUndoQuery(new URLSearchParams('status=nope&page=2'));
  expect(undoListApiPath(query)).toBe('/api/v1/receipt-reversals?page=2&size=20');
  expect(undoListApiPath({ status: 'PENDING', receiptId: 'r1', page: 0, size: 1 })).toBe(
    '/api/v1/receipt-reversals?status=PENDING&receipt_id=r1&page=0&size=1',
  );
});
