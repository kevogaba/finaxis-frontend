import { z } from 'zod';
import { trimToMinorUnit } from '@/lib/accounting/money';
import { businessDateSchema, uuidSchema } from '@/lib/api/wire';

/**
 * Wire shapes for the accounting reports (contract F.2). Every wire field is snake_case; the
 * camelCase transform lives only here. Amounts are decimal strings end to end (A.4, R9): a functional
 * amount is trimmed by the functional currency's minor unit, an own-currency amount by its own
 * currency. A zero the
 * platform fills in arrives as `0` and stays `0`. Dates are `dd-MM-yyyy` (`businessDateSchema`).
 * Enum-like fields (`account_class`, `section`, `entry_type`, `source_module`) are open strings, so a
 * value the backend adds displays as `Unknown (VALUE)` (see reference-data).
 */

/** A decimal string as the backend writes an amount: optional sign, digits, optional fraction. */
export const decimalSchema = z.string().regex(/^-?\d+(\.\d+)?$/);

/** A journal's gapless entry number: a decimal string of digits, never a JavaScript number. */
const entryNumberSchema = z.string().regex(/^\d+$/);

// --- F.2 TrialBalanceResponse ----------------------------------------------------------------

/** `TrialBalanceLineResponse`: functional figures use the report's currency, the rest the account's. */
const trialBalanceLineWire = z.object({
  account_id: uuidSchema,
  account_code: z.string(),
  account_name: z.string(),
  account_class: z.string(),
  opening_signed: decimalSchema,
  debit_movement: decimalSchema,
  credit_movement: decimalSchema,
  closing_signed: decimalSchema,
  closing_debit: decimalSchema,
  closing_credit: decimalSchema,
  account_currency_code: z.string(),
  account_currency_opening_signed: decimalSchema,
  account_currency_debit_movement: decimalSchema,
  account_currency_credit_movement: decimalSchema,
  account_currency_closing_signed: decimalSchema,
});

/** `TrialBalanceResponse`: the totals are the closing columns, functional only. */
export const trialBalanceSchema = z
  .object({
    functional_currency_code: z.string(),
    branch_id: uuidSchema.nullable(),
    fiscal_period_id: uuidSchema.nullable(),
    from_date: businessDateSchema,
    to_date: businessDateSchema,
    lines: z.array(trialBalanceLineWire),
    total_debit: decimalSchema,
    total_credit: decimalSchema,
    balanced: z.boolean(),
  })
  .transform((wire) => {
    const functional = wire.functional_currency_code;
    return {
      functionalCurrencyCode: functional,
      branchId: wire.branch_id,
      fiscalPeriodId: wire.fiscal_period_id,
      fromDate: wire.from_date,
      toDate: wire.to_date,
      lines: wire.lines.map((line) => {
        const own = line.account_currency_code;
        return {
          accountId: line.account_id,
          accountCode: line.account_code,
          accountName: line.account_name,
          accountClass: line.account_class,
          openingSigned: trimToMinorUnit(line.opening_signed, functional),
          debitMovement: trimToMinorUnit(line.debit_movement, functional),
          creditMovement: trimToMinorUnit(line.credit_movement, functional),
          closingSigned: trimToMinorUnit(line.closing_signed, functional),
          closingDebit: trimToMinorUnit(line.closing_debit, functional),
          closingCredit: trimToMinorUnit(line.closing_credit, functional),
          accountCurrencyCode: own,
          accountCurrencyOpeningSigned: trimToMinorUnit(line.account_currency_opening_signed, own),
          accountCurrencyDebitMovement: trimToMinorUnit(line.account_currency_debit_movement, own),
          accountCurrencyCreditMovement: trimToMinorUnit(
            line.account_currency_credit_movement,
            own,
          ),
          accountCurrencyClosingSigned: trimToMinorUnit(line.account_currency_closing_signed, own),
        };
      }),
      totalDebit: trimToMinorUnit(wire.total_debit, functional),
      totalCredit: trimToMinorUnit(wire.total_credit, functional),
      balanced: wire.balanced,
    };
  });

export type TrialBalance = z.output<typeof trialBalanceSchema>;
export type TrialBalanceLine = TrialBalance['lines'][number];

// --- F.2 AccountLedgerPageResponse -----------------------------------------------------------

/** `LedgerMovementResponse`: functional debit, credit and running balance; own-currency beside them. */
const ledgerMovementWire = z.object({
  line_id: uuidSchema,
  journal_entry_id: uuidSchema,
  entry_number: entryNumberSchema,
  entry_type: z.string(),
  posting_date: businessDateSchema,
  branch_id: uuidSchema.nullable(),
  debit: decimalSchema,
  credit: decimalSchema,
  narrative: z.string().nullable(),
  source_module: z.string(),
  subledger_reference: z.string().nullable(),
  running_balance_signed: decimalSchema,
  account_currency_debit: decimalSchema,
  account_currency_credit: decimalSchema,
  account_currency_running_balance_signed: decimalSchema,
});

/**
 * `AccountLedgerPageResponse`: one page of movements, oldest first. `next_cursor` is the sealed
 * token (kept unchanged; its shape is checked by `isLedgerCursor` where it is read), `null` on the
 * last page.
 */
export const ledgerPageSchema = z
  .object({
    account_id: uuidSchema,
    account_code: z.string(),
    account_name: z.string(),
    branch_id: uuidSchema.nullable(),
    from_date: businessDateSchema,
    to_date: businessDateSchema,
    functional_currency_code: z.string(),
    account_currency_code: z.string(),
    opening_signed: decimalSchema,
    account_currency_opening_signed: decimalSchema,
    movements: z.array(ledgerMovementWire),
    closing_signed: decimalSchema,
    account_currency_closing_signed: decimalSchema,
    next_cursor: z.string().nullable(),
  })
  .transform((wire) => {
    const functional = wire.functional_currency_code;
    const own = wire.account_currency_code;
    return {
      accountId: wire.account_id,
      accountCode: wire.account_code,
      accountName: wire.account_name,
      branchId: wire.branch_id,
      fromDate: wire.from_date,
      toDate: wire.to_date,
      functionalCurrencyCode: functional,
      accountCurrencyCode: own,
      openingSigned: trimToMinorUnit(wire.opening_signed, functional),
      accountCurrencyOpeningSigned: trimToMinorUnit(wire.account_currency_opening_signed, own),
      movements: wire.movements.map((movement) => ({
        lineId: movement.line_id,
        journalEntryId: movement.journal_entry_id,
        entryNumber: movement.entry_number,
        entryType: movement.entry_type,
        postingDate: movement.posting_date,
        branchId: movement.branch_id,
        debit: trimToMinorUnit(movement.debit, functional),
        credit: trimToMinorUnit(movement.credit, functional),
        narrative: movement.narrative,
        sourceModule: movement.source_module,
        subledgerReference: movement.subledger_reference,
        runningBalanceSigned: trimToMinorUnit(movement.running_balance_signed, functional),
        accountCurrencyDebit: trimToMinorUnit(movement.account_currency_debit, own),
        accountCurrencyCredit: trimToMinorUnit(movement.account_currency_credit, own),
        accountCurrencyRunningBalanceSigned: trimToMinorUnit(
          movement.account_currency_running_balance_signed,
          own,
        ),
      })),
      closingSigned: trimToMinorUnit(wire.closing_signed, functional),
      accountCurrencyClosingSigned: trimToMinorUnit(wire.account_currency_closing_signed, own),
      nextCursor: wire.next_cursor,
    };
  });

export type LedgerPage = z.output<typeof ledgerPageSchema>;
export type LedgerMovement = LedgerPage['movements'][number];

// --- F.2 AccountRollupResponse ---------------------------------------------------------------

/**
 * `AccountRollupResponse`: the window it covers and every node beneath the root in code order, not
 * paged. The figures are movements in the window.
 */
export const accountRollupSchema = z
  .object({
    functional_currency_code: z.string(),
    from_date: businessDateSchema,
    to_date: businessDateSchema,
    items: z.array(
      z.object({
        account_id: uuidSchema,
        account_code: z.string(),
        account_name: z.string(),
        account_class: z.string(),
        parent_account_id: uuidSchema.nullable(),
        depth: z.number().int(),
        own_signed: decimalSchema,
        subtree_signed: decimalSchema,
      }),
    ),
  })
  .transform((wire) => ({
    functionalCurrencyCode: wire.functional_currency_code,
    fromDate: wire.from_date,
    toDate: wire.to_date,
    items: wire.items.map((node) => ({
      accountId: node.account_id,
      accountCode: node.account_code,
      accountName: node.account_name,
      accountClass: node.account_class,
      parentAccountId: node.parent_account_id,
      depth: node.depth,
      ownSigned: trimToMinorUnit(node.own_signed, wire.functional_currency_code),
      subtreeSigned: trimToMinorUnit(node.subtree_signed, wire.functional_currency_code),
    })),
  }));

export type AccountRollup = z.output<typeof accountRollupSchema>;
export type RollupNode = AccountRollup['items'][number];

// --- F.2 BalanceSheetResponse ----------------------------------------------------------------

/**
 * `BalanceSheetLineResponse`: `amount` is as the statement presents it (a liability, equity or
 * income balance reads positive when it is a credit). The own-currency pair follows the account.
 */
const balanceSheetLineWire = z.object({
  account_id: uuidSchema,
  account_code: z.string(),
  account_name: z.string(),
  account_class: z.string(),
  parent_account_id: uuidSchema.nullable(),
  depth: z.number().int(),
  signed_amount: decimalSchema,
  amount: decimalSchema,
  account_currency_code: z.string(),
  account_currency_signed_amount: decimalSchema,
  account_currency_amount: decimalSchema,
});

/** `BalanceSheetSectionResponse`: the section is an open string, its total is functional. */
const balanceSheetSectionWire = z.object({
  section: z.string(),
  lines: z.array(balanceSheetLineWire),
  total: decimalSchema,
});

function balanceSheetSectionFrom(
  wire: z.output<typeof balanceSheetSectionWire>,
  functional: string,
) {
  return {
    section: wire.section,
    lines: wire.lines.map((line) => ({
      accountId: line.account_id,
      accountCode: line.account_code,
      accountName: line.account_name,
      accountClass: line.account_class,
      parentAccountId: line.parent_account_id,
      depth: line.depth,
      signedAmount: trimToMinorUnit(line.signed_amount, functional),
      amount: trimToMinorUnit(line.amount, functional),
      accountCurrencyCode: line.account_currency_code,
      accountCurrencySignedAmount: trimToMinorUnit(
        line.account_currency_signed_amount,
        line.account_currency_code,
      ),
      accountCurrencyAmount: trimToMinorUnit(
        line.account_currency_amount,
        line.account_currency_code,
      ),
    })),
    total: trimToMinorUnit(wire.total, functional),
  };
}

/** One date's figures: the sheet's own, and `BalanceSheetComparativeResponse` a year earlier. */
const balanceSheetFiguresWire = z.object({
  as_of_date: businessDateSchema,
  assets: balanceSheetSectionWire,
  liabilities: balanceSheetSectionWire,
  equity: balanceSheetSectionWire,
  current_earnings: decimalSchema,
  total_assets: decimalSchema,
  total_liabilities_and_equity: decimalSchema,
  balanced: z.boolean(),
});

function balanceSheetFiguresFrom(
  wire: z.output<typeof balanceSheetFiguresWire>,
  functional: string,
) {
  return {
    asOfDate: wire.as_of_date,
    assets: balanceSheetSectionFrom(wire.assets, functional),
    liabilities: balanceSheetSectionFrom(wire.liabilities, functional),
    equity: balanceSheetSectionFrom(wire.equity, functional),
    currentEarnings: trimToMinorUnit(wire.current_earnings, functional),
    totalAssets: trimToMinorUnit(wire.total_assets, functional),
    totalLiabilitiesAndEquity: trimToMinorUnit(wire.total_liabilities_and_equity, functional),
    balanced: wire.balanced,
  };
}

/**
 * `BalanceSheetResponse`: balances as of `as_of_date`. `current_earnings` is the profit
 * not yet closed to retained earnings. The platform proves it balanced or refuses, so `balanced` is kept
 * as sent. `comparative` is the same sheet a year earlier, `null` unless asked for.
 */
export const balanceSheetSchema = balanceSheetFiguresWire
  .extend({
    functional_currency_code: z.string(),
    branch_id: uuidSchema.nullable(),
    /** The date of the posted opening balances; `null` when there are none. */
    books_opened_on: businessDateSchema.nullable(),
    comparative: balanceSheetFiguresWire.nullable(),
  })
  .transform((wire) => {
    const functional = wire.functional_currency_code;
    return {
      functionalCurrencyCode: functional,
      branchId: wire.branch_id,
      booksOpenedOn: wire.books_opened_on,
      ...balanceSheetFiguresFrom(wire, functional),
      comparative:
        wire.comparative === null ? null : balanceSheetFiguresFrom(wire.comparative, functional),
    };
  });

export type BalanceSheet = z.output<typeof balanceSheetSchema>;
export type BalanceSheetSection = BalanceSheet['assets'];
export type BalanceSheetLine = BalanceSheetSection['lines'][number];

// --- F.2 IncomeStatementResponse -------------------------------------------------------------

/** `FinancialStatementLineResponse`: `amount` is presented as the statement shows it. */
const incomeStatementLineWire = z.object({
  account_id: uuidSchema,
  account_code: z.string(),
  account_name: z.string(),
  account_class: z.string(),
  parent_account_id: uuidSchema.nullable(),
  depth: z.number().int(),
  signed_amount: decimalSchema,
  amount: decimalSchema,
});

/** `FinancialStatementSectionResponse`. */
const incomeStatementSectionWire = z.object({
  section: z.string(),
  lines: z.array(incomeStatementLineWire),
  total: decimalSchema,
});

function statementSectionFrom(
  wire: z.output<typeof incomeStatementSectionWire>,
  functional: string,
) {
  return {
    section: wire.section,
    lines: wire.lines.map((line) => ({
      accountId: line.account_id,
      accountCode: line.account_code,
      accountName: line.account_name,
      accountClass: line.account_class,
      parentAccountId: line.parent_account_id,
      depth: line.depth,
      signedAmount: trimToMinorUnit(line.signed_amount, functional),
      amount: trimToMinorUnit(line.amount, functional),
    })),
    total: trimToMinorUnit(wire.total, functional),
  };
}

/** One window's figures: the statement's own, and `IncomeStatementComparativeResponse`. */
const incomeStatementFiguresWire = z.object({
  fiscal_period_id: uuidSchema.nullable(),
  from_date: businessDateSchema,
  to_date: businessDateSchema,
  /** The first day of the window the books cover; `null` when they cover none of it. */
  covers_from: businessDateSchema.nullable(),
  income: incomeStatementSectionWire,
  expenses: incomeStatementSectionWire,
  net_income: decimalSchema,
});

function incomeStatementFiguresFrom(
  wire: z.output<typeof incomeStatementFiguresWire>,
  functional: string,
  booksOpenedOn: string | null,
) {
  return {
    fiscalPeriodId: wire.fiscal_period_id,
    fromDate: wire.from_date,
    toDate: wire.to_date,
    coversFrom: wire.covers_from,
    booksOpenedOn,
    income: statementSectionFrom(wire.income, functional),
    expenses: statementSectionFrom(wire.expenses, functional),
    netIncome: trimToMinorUnit(wire.net_income, functional),
  };
}

/**
 * `IncomeStatementResponse`: movements in the window, with no own-currency fields. `comparative` is the
 * same statement a year earlier, `null` unless asked for; it names no fiscal period.
 */
export const incomeStatementSchema = incomeStatementFiguresWire
  .extend({
    functional_currency_code: z.string(),
    branch_id: uuidSchema.nullable(),
    books_opened_on: businessDateSchema.nullable(),
    comparative: incomeStatementFiguresWire.nullable(),
  })
  .transform((wire) => {
    const figuresFrom = (figures: z.output<typeof incomeStatementFiguresWire>) =>
      incomeStatementFiguresFrom(figures, wire.functional_currency_code, wire.books_opened_on);
    return {
      functionalCurrencyCode: wire.functional_currency_code,
      branchId: wire.branch_id,
      ...figuresFrom(wire),
      comparative: wire.comparative === null ? null : figuresFrom(wire.comparative),
    };
  });

export type IncomeStatement = z.output<typeof incomeStatementSchema>;
export type IncomeStatementSection = IncomeStatement['income'];
export type IncomeStatementLine = IncomeStatementSection['lines'][number];

// --- F.2 AccountBalanceResponse --------------------------------------------------------------

/**
 * `AccountBalanceResponse`: the balance as of the tenant's business date (`as_of_date`), never the
 * caller's date. Functional and own-currency balances are both signed (debit positive).
 */
export const accountBalanceSchema = z
  .object({
    account_id: uuidSchema,
    branch_id: uuidSchema.nullable(),
    as_of_date: businessDateSchema,
    functional_currency_code: z.string(),
    balance_signed: decimalSchema,
    account_currency_code: z.string(),
    account_currency_balance_signed: decimalSchema,
  })
  .transform((wire) => ({
    accountId: wire.account_id,
    branchId: wire.branch_id,
    asOfDate: wire.as_of_date,
    functionalCurrencyCode: wire.functional_currency_code,
    balanceSigned: trimToMinorUnit(wire.balance_signed, wire.functional_currency_code),
    accountCurrencyCode: wire.account_currency_code,
    accountCurrencyBalanceSigned: trimToMinorUnit(
      wire.account_currency_balance_signed,
      wire.account_currency_code,
    ),
  }));

export type AccountBalance = z.output<typeof accountBalanceSchema>;
