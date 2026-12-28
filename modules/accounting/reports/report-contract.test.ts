import { describe, expect, it } from 'vitest';

import {
  accountBalanceSchema,
  accountRollupSchema,
  balanceSheetSchema,
  incomeStatementSchema,
  ledgerPageSchema,
  trialBalanceSchema,
} from './report-contract';

const ID = '0f000000-0000-4000-8000-000000000001';
const LINE_ID = '0f000000-0000-4000-8000-000000000002';
const ACCOUNT = '0a000000-0000-4000-8000-000000000003';
const PERIOD = '0c000000-0000-4000-8000-000000000004';
const BRANCH = '0b100000-0000-4000-8000-00000000000a';
const CURSOR = `v1.${'a'.repeat(280)}.${'b'.repeat(300)}`;

function trialLine(overrides: Record<string, unknown> = {}) {
  return {
    account_id: ACCOUNT,
    account_code: '1000-1.2',
    account_name: 'Cash at bank',
    account_class: 'ASSET',
    opening_signed: '0.000000',
    debit_movement: '1000.000000',
    credit_movement: '0.000000',
    closing_signed: '1000.000000',
    closing_debit: '1000.000000',
    closing_credit: '0',
    account_currency_code: 'KES',
    account_currency_opening_signed: '0.000000',
    account_currency_debit_movement: '1000.000000',
    account_currency_credit_movement: '0',
    account_currency_closing_signed: '1000.000000',
    ...overrides,
  };
}

function trialBalance(overrides: Record<string, unknown> = {}) {
  return {
    functional_currency_code: 'KES',
    branch_id: null,
    fiscal_period_id: null,
    from_date: '01-01-2026',
    to_date: '07-09-2026',
    lines: [trialLine()],
    total_debit: '1000.000000',
    total_credit: '1000.000000',
    balanced: true,
    ...overrides,
  };
}

describe('trialBalanceSchema (contract F.2)', () => {
  it('trims a trial-balance line at scale 6 to KES 2 places and keeps 0 as 0', () => {
    const report = trialBalanceSchema.parse(trialBalance());
    expect(report.lines[0]).toMatchObject({
      accountId: ACCOUNT,
      accountCode: '1000-1.2',
      accountName: 'Cash at bank',
      accountClass: 'ASSET',
      openingSigned: '0.00',
      debitMovement: '1000.00',
      creditMovement: '0.00',
      closingSigned: '1000.00',
      closingDebit: '1000.00',
      closingCredit: '0',
    });
    expect(report.totalDebit).toBe('1000.00');
    expect(report.totalCredit).toBe('1000.00');
    expect(report.balanced).toBe(true);
    expect(report.fromDate).toBe('01-01-2026');
    expect(report.toDate).toBe('07-09-2026');
    expect(report.branchId).toBeNull();
    expect(report.fiscalPeriodId).toBeNull();
  });

  it('keeps a USD line own-currency figures trimmed by USD, not the functional currency', () => {
    const report = trialBalanceSchema.parse(
      trialBalance({
        lines: [
          trialLine({
            account_code: '1000-3.2',
            account_currency_code: 'USD',
            account_currency_opening_signed: '0.000000',
            account_currency_debit_movement: '1000.000000',
            account_currency_closing_signed: '1000.000000',
            opening_signed: '129500.000000',
            closing_signed: '129500.000000',
            closing_debit: '129500.000000',
            debit_movement: '129500.000000',
          }),
        ],
      }),
    );
    const line = report.lines[0];
    expect(line?.accountCurrencyCode).toBe('USD');
    expect(line?.accountCurrencyDebitMovement).toBe('1000.00');
    expect(line?.accountCurrencyClosingSigned).toBe('1000.00');
    expect(line?.closingDebit).toBe('129500.00');
  });

  it('keeps 98765432110379258.210000 as 98765432110379258.21', () => {
    const report = trialBalanceSchema.parse(
      trialBalance({
        total_debit: '98765432110379258.210000',
        total_credit: '98765432110379258.21',
      }),
    );
    expect(report.totalDebit).toBe('98765432110379258.21');
    expect(report.totalCredit).toBe('98765432110379258.21');
  });

  it('rejects an ISO from_date', () => {
    expect(() => trialBalanceSchema.parse(trialBalance({ from_date: '2026-01-01' }))).toThrow();
  });

  it('rejects a numeric amount (1000 instead of "1000")', () => {
    expect(() => trialBalanceSchema.parse(trialBalance({ total_debit: 1000 }))).toThrow();
  });

  it('tolerates an unknown account_class', () => {
    const report = trialBalanceSchema.parse(
      trialBalance({ lines: [trialLine({ account_class: 'REVENUE' })] }),
    );
    expect(report.lines[0]?.accountClass).toBe('REVENUE');
  });
});

function movement(overrides: Record<string, unknown> = {}) {
  return {
    line_id: LINE_ID,
    journal_entry_id: ID,
    entry_number: '12',
    entry_type: 'STANDARD',
    posting_date: '02-01-2026',
    branch_id: BRANCH,
    debit: '1000.000000',
    credit: '0',
    narrative: null,
    source_module: 'accounting',
    subledger_reference: null,
    running_balance_signed: '1000.000000',
    account_currency_debit: '1000.000000',
    account_currency_credit: '0',
    account_currency_running_balance_signed: '1000.000000',
    ...overrides,
  };
}

function ledgerPage(overrides: Record<string, unknown> = {}) {
  return {
    account_id: ACCOUNT,
    account_code: '1000-1.2',
    account_name: 'Cash on hand',
    branch_id: null,
    from_date: '01-01-2026',
    to_date: '07-09-2026',
    functional_currency_code: 'KES',
    account_currency_code: 'KES',
    opening_signed: '0.000000',
    account_currency_opening_signed: '0.000000',
    movements: [movement()],
    closing_signed: '1000.000000',
    account_currency_closing_signed: '1000.000000',
    next_cursor: null,
    ...overrides,
  };
}

describe('ledgerPageSchema (contract F.2)', () => {
  it('parses a ledger page whose next_cursor is a 600-character v1 token and whose last page has null', () => {
    const more = ledgerPageSchema.parse(
      ledgerPage({ next_cursor: `v1.${'a'.repeat(200)}.${'b'.repeat(396)}` }),
    );
    expect(more.nextCursor).toHaveLength(600);
    const last = ledgerPageSchema.parse(ledgerPage());
    expect(last.nextCursor).toBeNull();
  });

  it('maps each movement to camelCase, keeping entry_number as a decimal string', () => {
    const page = ledgerPageSchema.parse(ledgerPage({ next_cursor: CURSOR }));
    expect(page.movements[0]).toMatchObject({
      lineId: LINE_ID,
      journalEntryId: ID,
      entryNumber: '12',
      entryType: 'STANDARD',
      postingDate: '02-01-2026',
      branchId: BRANCH,
      debit: '1000.00',
      credit: '0',
      narrative: null,
      sourceModule: 'accounting',
      subledgerReference: null,
      runningBalanceSigned: '1000.00',
      accountCurrencyDebit: '1000.00',
      accountCurrencyCredit: '0',
      accountCurrencyRunningBalanceSigned: '1000.00',
    });
    expect(page.openingSigned).toBe('0.00');
    expect(page.closingSigned).toBe('1000.00');
  });

  it('rejects an entry_number that is not digits', () => {
    expect(() =>
      ledgerPageSchema.parse(ledgerPage({ movements: [movement({ entry_number: '1.0' })] })),
    ).toThrow();
  });
});

describe('accountRollupSchema (contract F.2)', () => {
  it('parses a rollup item with parent_account_id null and depth 1, its amounts with every decimal of the currency', () => {
    const rollup = accountRollupSchema.parse({
      functional_currency_code: 'KES',
      from_date: '01-01-2026',
      to_date: '07-09-2026',
      items: [
        {
          account_id: ACCOUNT,
          account_code: '1000',
          account_name: 'Assets',
          account_class: 'ASSET',
          parent_account_id: null,
          depth: 1,
          own_signed: '0.000000',
          subtree_signed: '98765432110379258.210000',
        },
      ],
    });
    expect(rollup.items[0]).toEqual({
      accountId: ACCOUNT,
      accountCode: '1000',
      accountName: 'Assets',
      accountClass: 'ASSET',
      parentAccountId: null,
      depth: 1,
      ownSigned: '0.00',
      subtreeSigned: '98765432110379258.21',
    });
  });
});

function section(section: string, lines: unknown[], total: string) {
  return { section, lines, total };
}

describe('balanceSheetSchema (contract F.2)', () => {
  it('parses a balance sheet with an empty equity section', () => {
    const sheet = balanceSheetSchema.parse({
      functional_currency_code: 'KES',
      branch_id: null,
      books_opened_on: null,
      as_of_date: '07-09-2026',
      assets: section(
        'ASSETS',
        [
          {
            account_id: ACCOUNT,
            account_code: '1000-1.2',
            account_name: 'Cash at bank',
            account_class: 'ASSET',
            parent_account_id: null,
            depth: 1,
            signed_amount: '1000.000000',
            amount: '1000.000000',
            account_currency_code: 'USD',
            account_currency_signed_amount: '10.000000',
            account_currency_amount: '10.000000',
          },
        ],
        '1000.000000',
      ),
      liabilities: section('LIABILITIES', [], '0'),
      equity: section('EQUITY', [], '0'),
      current_earnings: '0',
      total_assets: '1000.000000',
      total_liabilities_and_equity: '0',
      balanced: false,
      comparative: null,
    });
    expect(sheet.comparative).toBeNull();
    expect(sheet.equity).toEqual({ section: 'EQUITY', lines: [], total: '0' });
    expect(sheet.assets.lines[0]).toMatchObject({
      signedAmount: '1000.00',
      amount: '1000.00',
      accountCurrencyCode: 'USD',
      accountCurrencySignedAmount: '10.00',
      accountCurrencyAmount: '10.00',
    });
    expect(sheet.totalAssets).toBe('1000.00');
    expect(sheet.currentEarnings).toBe('0');
    expect(sheet.asOfDate).toBe('07-09-2026');
  });
});

describe('comparative figures (contract F.2, AG-24)', () => {
  it('parses the balance sheet a year earlier in the same functional currency', () => {
    const sheet = balanceSheetSchema.parse({
      functional_currency_code: 'KES',
      branch_id: null,
      books_opened_on: null,
      as_of_date: '07-09-2026',
      assets: section('ASSETS', [], '0'),
      liabilities: section('LIABILITIES', [], '0'),
      equity: section('EQUITY', [], '0'),
      current_earnings: '0',
      total_assets: '0',
      total_liabilities_and_equity: '0',
      balanced: true,
      comparative: {
        as_of_date: '07-09-2025',
        assets: section('ASSETS', [], '80.000000'),
        liabilities: section('LIABILITIES', [], '50.000000'),
        equity: section('EQUITY', [], '0'),
        current_earnings: '30.000000',
        total_assets: '80.000000',
        total_liabilities_and_equity: '80.000000',
        balanced: true,
      },
    });
    expect(sheet.comparative).toMatchObject({
      asOfDate: '07-09-2025',
      assets: { total: '80.00' },
      currentEarnings: '30.00',
      totalLiabilitiesAndEquity: '80.00',
      balanced: true,
    });
  });

  it('parses the income statement a year earlier', () => {
    const statement = incomeStatementSchema.parse({
      branch_id: null,
      functional_currency_code: 'KES',
      books_opened_on: '31-12-2025',
      fiscal_period_id: PERIOD,
      from_date: '01-01-2026',
      to_date: '31-01-2026',
      covers_from: '01-01-2026',
      income: section('INCOME', [], '0'),
      expenses: section('EXPENSES', [], '0'),
      net_income: '0',
      comparative: {
        fiscal_period_id: null,
        from_date: '01-01-2025',
        to_date: '31-01-2025',
        covers_from: '01-01-2025',
        income: section('INCOME', [], '12.500000'),
        expenses: section('EXPENSES', [], '0'),
        net_income: '12.500000',
      },
    });
    expect(statement.comparative).toMatchObject({
      fromDate: '01-01-2025',
      toDate: '31-01-2025',
      netIncome: '12.50',
      coversFrom: '01-01-2025',
      booksOpenedOn: '31-12-2025',
    });
  });
});

describe('incomeStatementSchema (contract F.2)', () => {
  it('parses an income statement in its functional currency, with what the books cover', () => {
    const statement = incomeStatementSchema.parse({
      branch_id: null,
      functional_currency_code: 'KES',
      books_opened_on: '31-12-2025',
      fiscal_period_id: PERIOD,
      from_date: '01-01-2026',
      to_date: '31-01-2026',
      covers_from: '01-01-2026',
      income: section(
        'INCOME',
        [
          {
            account_id: ACCOUNT,
            account_code: '4000-1.2',
            account_name: 'Interest income',
            account_class: 'INCOME',
            parent_account_id: null,
            depth: 1,
            signed_amount: '-134215.000000',
            amount: '134215.000000',
          },
        ],
        '134215.000000',
      ),
      expenses: section('EXPENSES', [], '0'),
      net_income: '134215.000000',
      comparative: null,
    });
    expect(statement.comparative).toBeNull();
    expect(statement.fiscalPeriodId).toBe(PERIOD);
    expect(statement.income.lines[0]).toMatchObject({
      signedAmount: '-134215.00',
      amount: '134215.00',
    });
    expect(statement.income.total).toBe('134215.00');
    expect(statement.netIncome).toBe('134215.00');
    expect(statement.fromDate).toBe('01-01-2026');
  });

  it('tolerates an unknown section', () => {
    const statement = incomeStatementSchema.parse({
      branch_id: null,
      functional_currency_code: 'KES',
      books_opened_on: '31-12-2025',
      fiscal_period_id: null,
      from_date: '01-01-2026',
      to_date: '31-01-2026',
      covers_from: '01-01-2026',
      income: section('OTHER', [], '0'),
      expenses: section('EXPENSES', [], '0'),
      net_income: '0',
      comparative: null,
    });
    expect(statement.income.section).toBe('OTHER');
  });
});

describe('accountBalanceSchema (contract F.2)', () => {
  it('parses the account balance with its business date and own-currency balance', () => {
    const balance = accountBalanceSchema.parse({
      account_id: ACCOUNT,
      branch_id: null,
      as_of_date: '07-09-2026',
      functional_currency_code: 'KES',
      balance_signed: '-41000.000000',
      account_currency_code: 'KES',
      account_currency_balance_signed: '-41000.000000',
    });
    expect(balance).toEqual({
      accountId: ACCOUNT,
      branchId: null,
      asOfDate: '07-09-2026',
      functionalCurrencyCode: 'KES',
      balanceSigned: '-41000.00',
      accountCurrencyCode: 'KES',
      accountCurrencyBalanceSigned: '-41000.00',
    });
  });
});
