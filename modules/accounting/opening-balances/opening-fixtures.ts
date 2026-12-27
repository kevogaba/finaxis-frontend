import type { OpeningBatch, OpeningLine } from './opening-contract';

/** Test data for the opening-balance unit tests. */
export const BATCH_ID = '0d000000-0000-4000-8000-000000000001';
export const MAKER = '0a000000-0000-4000-8000-000000000001';
export const CHECKER = '0a000000-0000-4000-8000-000000000002';
export const REQUEST_ID = '0e000000-0000-4000-8000-000000000001';
export const CASH = '0c000000-0000-4000-8000-000000000001';
export const EQUITY = '0c000000-0000-4000-8000-000000000002';
export const USD_BANK = '0c000000-0000-4000-8000-000000000003';
export const BRANCH = '0b000000-0000-4000-8000-000000000001';

export function openingBatch(overrides: Partial<OpeningBatch> = {}): OpeningBatch {
  return {
    id: BATCH_ID,
    openingDate: '31-08-2026',
    description: 'From the old system',
    functionalCurrencyCode: 'KES',
    status: 'DRAFT',
    statusReason: null,
    createdBy: MAKER,
    submittedBy: null,
    submittedAt: null,
    decidedBy: null,
    decidedAt: null,
    postingRequestId: null,
    reversedBy: null,
    reversedAt: null,
    reversalPostingRequestId: null,
    rowVersion: 3,
    journals: [],
    totalDebit: '100.00',
    totalCredit: '100.00',
    lineCount: 2,
    ...overrides,
  };
}

export function openingLine(overrides: Partial<OpeningLine> = {}): OpeningLine {
  return {
    lineNumber: 1,
    branchId: null,
    accountId: CASH,
    accountCode: '1010',
    accountName: 'Cash',
    currency: 'KES',
    side: 'DEBIT',
    amount: '100.00',
    exchangeRate: '1',
    functionalAmount: '100.000000',
    subledgerItemCount: null,
    ...overrides,
  };
}
