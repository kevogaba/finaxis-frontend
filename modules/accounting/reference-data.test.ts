import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_CLASSES,
  ACCOUNT_USAGES,
  CLOSE_REQUEST_STATUSES,
  closeRequestTone,
  CONTROL_SUBLEDGER_KINDS,
  DESIGNATIONS,
  EXCHANGE_RATE_STATUSES,
  EXCHANGE_RATE_TOLERANCE_STATUSES,
  EXCHANGE_RATE_TYPES,
  exchangeRateTone,
  FISCAL_PERIOD_STATUSES,
  FISCAL_YEAR_LAYOUT_KINDS,
  adoptionTone,
  CHART_TEMPLATE_ADOPTION_STATUSES,
  JOURNAL_ENTRY_TYPES,
  journalEntryTypeTone,
  POSTING_REQUEST_STATUSES,
  GL_ACCOUNT_STATUSES,
  labelFor,
  MANUAL_JOURNAL_STATUSES,
  manualJournalTone,
  NORMAL_BALANCES,
  OPENING_BATCH_STATUSES,
  openingBatchTone,
  POSTING_SIDES,
  periodStatusTone,
  STATEMENT_SECTIONS,
  statusTone,
  WEEK_PATTERNS,
} from './reference-data';

const values = (table: readonly { value: string }[]) => table.map((entry) => entry.value);

describe('accounting reference data (contract B.4)', () => {
  it('pins the opening batch statuses, with a tone for each', () => {
    expect(OPENING_BATCH_STATUSES.map(({ value }) => [value, openingBatchTone(value)])).toEqual([
      ['DRAFT', 'info'],
      ['PENDING_APPROVAL', 'warning'],
      ['POSTED', 'success'],
      ['CANCELLED', 'default'],
      ['REVERSED', 'warning'],
    ]);
  });

  it('pins the chart template request statuses, with a tone for each', () => {
    expect(
      CHART_TEMPLATE_ADOPTION_STATUSES.map(({ value }) => [value, adoptionTone(value)]),
    ).toEqual([
      ['PENDING_APPROVAL', 'warning'],
      ['APPROVED', 'success'],
      ['REJECTED', 'error'],
      ['WITHDRAWN', 'default'],
    ]);
    expect(adoptionTone('A_NEW_STATUS')).toBe('default');
  });

  it('pins each table to the backend enum values, in the contract order', () => {
    expect(values(ACCOUNT_CLASSES)).toEqual(['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE']);
    expect(values(ACCOUNT_USAGES)).toEqual(['HEADER', 'POSTABLE']);
    expect(values(GL_ACCOUNT_STATUSES)).toEqual([
      'DRAFT',
      'PENDING_APPROVAL',
      'ACTIVE',
      'INACTIVE',
      'CANCELLED',
    ]);
    expect(values(NORMAL_BALANCES)).toEqual(['DEBIT', 'CREDIT']);
    expect(values(DESIGNATIONS)).toEqual([
      'FX_ROUNDING',
      'FX_REVALUATION',
      'FX_REALISED',
      'RETAINED_EARNINGS',
      'STATUTORY_RESERVE',
      'INTER_BRANCH',
      'RECEIPTS_CLEARING',
      'PAYOUTS_CLEARING',
      'CASH_OVER_SHORT',
    ]);
    expect(values(CONTROL_SUBLEDGER_KINDS)).toEqual([
      'SAVINGS_DEPOSITS',
      'MEMBER_DEPOSITS',
      'SHARE_CAPITAL',
      'LOAN_PRINCIPAL',
      'ACCRUED_INTEREST_RECEIVABLE',
      'ACCRUED_INTEREST_PAYABLE',
      'TELLER_CASH',
      'SUSPENSE',
    ]);
  });

  it('labels each value in plain words', () => {
    expect(labelFor(ACCOUNT_USAGES, 'HEADER')).toBe('Header');
    expect(labelFor(ACCOUNT_USAGES, 'POSTABLE')).toBe('Postable');
    expect(labelFor(DESIGNATIONS, 'FX_ROUNDING')).toBe('FX rounding');
    expect(labelFor(DESIGNATIONS, 'FX_REVALUATION')).toBe('FX revaluation');
    expect(labelFor(DESIGNATIONS, 'FX_REALISED')).toBe('Realised FX gain or loss');
    expect(labelFor(DESIGNATIONS, 'RETAINED_EARNINGS')).toBe('Retained earnings');
    expect(labelFor(DESIGNATIONS, 'STATUTORY_RESERVE')).toBe('Statutory reserve');
    expect(labelFor(DESIGNATIONS, 'INTER_BRANCH')).toBe('Inter-branch');
    expect(labelFor(DESIGNATIONS, 'RECEIPTS_CLEARING')).toBe('Receipts clearing');
    expect(labelFor(DESIGNATIONS, 'PAYOUTS_CLEARING')).toBe('Payouts clearing');
    expect(labelFor(DESIGNATIONS, 'CASH_OVER_SHORT')).toBe('Cash over and short');
    expect(labelFor(GL_ACCOUNT_STATUSES, 'PENDING_APPROVAL')).toBe('Pending approval');
    expect(labelFor(CONTROL_SUBLEDGER_KINDS, 'ACCRUED_INTEREST_RECEIVABLE')).toBe(
      'Accrued interest receivable',
    );
  });

  it('shows an unknown value as Unknown (VALUE) rather than hiding it', () => {
    expect(labelFor(ACCOUNT_CLASSES, 'REVENUE')).toBe('Unknown (REVENUE)');
    expect(labelFor(DESIGNATIONS, '')).toBe('Unknown ()');
  });

  it('tones each account status with the StatusChip tone names', () => {
    expect(statusTone('ACTIVE')).toBe('success');
    expect(statusTone('DRAFT')).toBe('warning');
    expect(statusTone('PENDING_APPROVAL')).toBe('warning');
    expect(statusTone('INACTIVE')).toBe('default');
    expect(statusTone('CANCELLED')).toBe('default');
    expect(statusTone('SOMETHING_NEW')).toBe('default');
  });
});

describe('fiscal calendar reference data (contract C.4)', () => {
  it('pins each fiscal table to the backend enum values, in the contract order', () => {
    expect(values(FISCAL_PERIOD_STATUSES)).toEqual(['FUTURE', 'OPEN', 'CLOSED', 'LOCKED']);
    expect(values(CLOSE_REQUEST_STATUSES)).toEqual([
      'PENDING',
      'APPROVED',
      'REJECTED',
      'WITHDRAWN',
    ]);
    expect(values(FISCAL_YEAR_LAYOUT_KINDS)).toEqual([
      'CALENDAR_MONTHS',
      'WEEK_PATTERN',
      'EXPLICIT',
      'UNDIVIDED',
    ]);
    expect(values(WEEK_PATTERNS)).toEqual(['FOUR_FOUR_FIVE', 'THIRTEEN_FOUR_WEEK']);
  });

  it('labels each fiscal value in plain words', () => {
    expect(labelFor(FISCAL_PERIOD_STATUSES, 'FUTURE')).toBe('Future');
    expect(labelFor(CLOSE_REQUEST_STATUSES, 'WITHDRAWN')).toBe('Withdrawn');
    expect(labelFor(FISCAL_YEAR_LAYOUT_KINDS, 'WEEK_PATTERN')).toBe(
      'Week pattern (4-4-5 or 13 × 4 weeks)',
    );
    expect(labelFor(FISCAL_YEAR_LAYOUT_KINDS, 'UNDIVIDED')).toBe(
      'No periods yet (add them one by one)',
    );
    expect(labelFor(WEEK_PATTERNS, 'THIRTEEN_FOUR_WEEK')).toBe('13 periods of 4 weeks');
    expect(labelFor(WEEK_PATTERNS, 'FOUR_FOUR_FIVE')).toBe('4-4-5 weeks');
  });

  it('tones each period status and close request status', () => {
    expect(periodStatusTone('FUTURE')).toBe('info');
    expect(periodStatusTone('OPEN')).toBe('success');
    expect(periodStatusTone('CLOSED')).toBe('warning');
    expect(periodStatusTone('LOCKED')).toBe('default');
    expect(periodStatusTone('SOMETHING_NEW')).toBe('default');
    expect(closeRequestTone('PENDING')).toBe('warning');
    expect(closeRequestTone('APPROVED')).toBe('success');
    expect(closeRequestTone('REJECTED')).toBe('error');
    expect(closeRequestTone('WITHDRAWN')).toBe('default');
    expect(closeRequestTone('SOMETHING_NEW')).toBe('default');
  });

  it('leaves the GL account status tones unchanged', () => {
    expect(statusTone('OPEN')).toBe('default');
  });
});

describe('manual journal reference data (contract D.5)', () => {
  it('pins the manual journal statuses and posting sides to the backend enums', () => {
    expect(values(MANUAL_JOURNAL_STATUSES)).toEqual([
      'DRAFT',
      'PENDING_APPROVAL',
      'POSTED',
      'CANCELLED',
    ]);
    expect(values(POSTING_SIDES)).toEqual(['DEBIT', 'CREDIT']);
  });

  it('labels the statuses and sides in plain words', () => {
    expect(labelFor(MANUAL_JOURNAL_STATUSES, 'PENDING_APPROVAL')).toBe('Pending approval');
    expect(labelFor(POSTING_SIDES, 'CREDIT')).toBe('Credit');
    expect(labelFor(MANUAL_JOURNAL_STATUSES, 'VOIDED')).toBe('Unknown (VOIDED)');
  });

  it('tones a manual journal status, and an unknown one as neutral', () => {
    expect(manualJournalTone('DRAFT')).toBe('info');
    expect(manualJournalTone('PENDING_APPROVAL')).toBe('warning');
    expect(manualJournalTone('POSTED')).toBe('success');
    expect(manualJournalTone('CANCELLED')).toBe('default');
    expect(manualJournalTone('VOIDED')).toBe('default');
  });
});

describe('posted journal reference data (contract E.4)', () => {
  it('pins the entry types and posting request statuses to E.4, in the contract order', () => {
    expect(values(JOURNAL_ENTRY_TYPES)).toEqual([
      'STANDARD',
      'MANUAL',
      'REVERSAL',
      'REVALUATION',
      'CLOSING',
      'OPENING',
      'APPROPRIATION',
      'ACCRUAL',
    ]);
    expect(values(POSTING_REQUEST_STATUSES)).toEqual(['PENDING', 'POSTED']);
  });

  it('labels each entry type and status in plain words', () => {
    expect(labelFor(JOURNAL_ENTRY_TYPES, 'STANDARD')).toBe('Standard');
    expect(labelFor(JOURNAL_ENTRY_TYPES, 'MANUAL')).toBe('Manual');
    expect(labelFor(JOURNAL_ENTRY_TYPES, 'REVERSAL')).toBe('Reversal');
    expect(labelFor(JOURNAL_ENTRY_TYPES, 'REVALUATION')).toBe('FX revaluation');
    expect(labelFor(JOURNAL_ENTRY_TYPES, 'CLOSING')).toBe('Year-end closing');
    expect(labelFor(JOURNAL_ENTRY_TYPES, 'OPENING')).toBe('Opening balances');
    expect(labelFor(JOURNAL_ENTRY_TYPES, 'APPROPRIATION')).toBe('Surplus appropriation');
    expect(labelFor(JOURNAL_ENTRY_TYPES, 'ACCRUAL')).toBe('Accrued interest');
    expect(labelFor(POSTING_REQUEST_STATUSES, 'PENDING')).toBe('Pending');
    expect(labelFor(POSTING_REQUEST_STATUSES, 'POSTED')).toBe('Posted');
  });

  it('tones a manual journal info, a reversal warning, and the rest neutral', () => {
    expect(journalEntryTypeTone('MANUAL')).toBe('info');
    expect(journalEntryTypeTone('REVERSAL')).toBe('warning');
    expect(journalEntryTypeTone('STANDARD')).toBe('default');
    expect(journalEntryTypeTone('REVALUATION')).toBe('default');
    expect(journalEntryTypeTone('SOMETHING_NEW')).toBe('default');
  });
});

describe('statement reference data (contract F.3)', () => {
  it('pins StatementSection to the backend values, in the contract order, with plain labels', () => {
    expect(STATEMENT_SECTIONS).toEqual([
      { value: 'ASSETS', label: 'Assets' },
      { value: 'LIABILITIES', label: 'Liabilities' },
      { value: 'EQUITY', label: 'Equity' },
      { value: 'INCOME', label: 'Income' },
      { value: 'EXPENSES', label: 'Expenses' },
    ]);
  });

  it('shows an unknown section as Unknown (VALUE)', () => {
    expect(labelFor(STATEMENT_SECTIONS, 'OTHER')).toBe('Unknown (OTHER)');
  });
});

describe('exchange rate reference data', () => {
  it('pins the types and statuses to the backend enums', () => {
    expect(values(EXCHANGE_RATE_TYPES)).toEqual(['DAILY', 'CLOSING']);
    expect(values(EXCHANGE_RATE_STATUSES)).toEqual([
      'PENDING',
      'APPROVED',
      'REJECTED',
      'WITHDRAWN',
      'SUPERSEDED',
      'REVOKED',
    ]);
  });

  it('tones a status, and a closed or unknown one as neutral', () => {
    expect(exchangeRateTone('PENDING')).toBe('warning');
    expect(exchangeRateTone('APPROVED')).toBe('success');
    expect(exchangeRateTone('REJECTED')).toBe('error');
    expect(exchangeRateTone('SUPERSEDED')).toBe('default');
    expect(exchangeRateTone('SOMETHING_NEW')).toBe('default');
  });
});

describe('EXCHANGE_RATE_TOLERANCE_STATUSES', () => {
  it('ends a tolerance as Retired, which a rate never is', () => {
    expect(EXCHANGE_RATE_TOLERANCE_STATUSES.map((entry) => entry.value)).toEqual([
      'PENDING',
      'APPROVED',
      'REJECTED',
      'WITHDRAWN',
      'RETIRED',
    ]);
    expect(exchangeRateTone('RETIRED')).toBe('default');
  });
});
