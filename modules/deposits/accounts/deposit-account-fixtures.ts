import type { DepositAccount, DepositStatement, StatedAccount } from './deposit-account-contract';

/** A member's everyday savings as a test needs it. */
export const accountFixture = (more: Partial<DepositAccount> = {}): DepositAccount => ({
  id: '60100000-0000-4000-8000-000000000002',
  accountNumber: 'S-GF-000001-ORDINARY',
  memberId: '1e000000-0000-4000-8000-000000000001',
  productId: '60000000-0000-4000-8000-000000000002',
  productName: 'Everyday savings',
  productType: 'ORDINARY',
  branchId: '10000000-0000-4000-8000-000000000001',
  status: 'OPEN',
  currencyCode: 'KES',
  balance: '24000.00',
  availableBalance: '24000.00',
  openedOn: '05-01-2026',
  closedOn: null,
  rowVersion: 0,
  interestRoute: null,
  savings: {
    name: null,
    target: null,
    lastMemberActivityOn: null,
    dormantSince: null,
    termRunning: false,
  },
  ...more,
});

export const statedFixture = (balance: string, more: Partial<StatedAccount> = {}) =>
  ({
    id: balance,
    accountNumber: `S-${balance}`,
    productName: 'Everyday savings',
    branchId: 'branch-1',
    status: 'OPEN',
    currencyCode: 'KES',
    balance,
    heldAmount: '0.00',
    accruedInterest: '0.00',
    ...more,
  }) satisfies StatedAccount;

export const statementFixture = (more: Partial<DepositStatement> = {}): DepositStatement => ({
  accountNumber: 'S-GF-000001-ORDINARY',
  currencyCode: 'KES',
  from: '01-02-2026',
  to: '28-02-2026',
  openingBalance: '10000.00',
  closingBalance: '10500.00',
  heldAmount: '0.00',
  accruedInterest: '0.00',
  lines: [
    {
      movementId: '60200000-0000-4000-8000-000000000001',
      type: 'CREDIT',
      valueDate: '01-02-2026',
      amount: '500.00',
      balance: '10500.00',
    },
  ],
  nextCursor: null,
  ...more,
});
