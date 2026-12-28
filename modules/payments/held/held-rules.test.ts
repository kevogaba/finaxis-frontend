import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import { recordsMoneyFrom, takesCashFrom, usesHeldMoney } from './held-rules';

const BRANCH = '08000000-0000-4000-8000-000000000001';
const holds = (...codes: string[]): PermissionHolder => ({
  permissions: codes,
  tenantPermissions: codes,
});

describe('usesHeldMoney', () => {
  it('needs to see receipts and to record them at the branch', () => {
    expect(usesHeldMoney(holds('receipt.view', 'receipt.record'), 'ACTIVE', BRANCH)).toBe(true);
    expect(usesHeldMoney(holds('receipt.view'), 'ACTIVE', BRANCH)).toBe(false);
    expect(usesHeldMoney(holds('receipt.record'), 'ACTIVE', BRANCH)).toBe(false);
  });

  it('is over once the member has left', () => {
    const holder = holds('receipt.view', 'receipt.record');
    expect(usesHeldMoney(holder, 'EXITED', BRANCH)).toBe(false);
  });
});

describe('takesCashFrom', () => {
  it('is for who may hold a till, from somebody who has not left', () => {
    const teller = holds('till.view', 'till_session.operate');
    expect(takesCashFrom(teller, 'SUBMITTED')).toBe(true);
    expect(takesCashFrom(teller, 'EXITED')).toBe(false);
    expect(takesCashFrom(holds('till.view'), 'ACTIVE')).toBe(false);
  });
});

describe('recordsMoneyFrom', () => {
  it('is for who records receipts, from somebody who has not left', () => {
    const holder = holds('receipt.view', 'receipt.record', 'settlement_account.view');
    expect(recordsMoneyFrom(holder, 'APPROVED')).toBe(true);
    expect(recordsMoneyFrom(holder, 'EXITED')).toBe(false);
    expect(recordsMoneyFrom(holds('receipt.view'), 'ACTIVE')).toBe(false);
  });
});
