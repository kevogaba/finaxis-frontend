import { z } from 'zod';
import { trimToMinorUnit } from '@/lib/accounting/money';
import { businessDateSchema, uuidSchema } from '@/lib/api/wire';
import { decimalSchema } from './report-contract';

/**
 * Wire shapes of the two statements read through the pack's reporting lines
 * (`ClassifiedStatementApiDtos.kt`). Every amount is in the functional currency. `comparative` is the
 * same statement a year earlier, `null` unless asked for.
 */

/** Either year's window. `covers_from` is null when the opening balances leave no day of it. */
const datesWire = z.object({
  fiscal_period_id: uuidSchema.nullable(),
  from_date: businessDateSchema,
  to_date: businessDateSchema,
  covers_from: businessDateSchema.nullable(),
  books_opened_on: businessDateSchema.nullable(),
});

const headWire = z.object({
  functional_currency_code: z.string(),
  branch_id: uuidSchema.nullable(),
  pack_version_id: uuidSchema,
  language_code: z.string(),
});

const datesFrom = (wire: z.output<typeof datesWire>) => ({
  fiscalPeriodId: wire.fiscal_period_id,
  fromDate: wire.from_date,
  toDate: wire.to_date,
  coversFrom: wire.covers_from,
  booksOpenedOn: wire.books_opened_on,
});

const headFrom = (wire: z.output<typeof headWire>) => ({
  functionalCurrencyCode: wire.functional_currency_code,
  branchId: wire.branch_id,
  packVersionId: wire.pack_version_id,
  languageCode: wire.language_code,
});

export type StatementDates = ReturnType<typeof datesFrom>;

// --- CashFlowStatementResponse ---------------------------------------------------------------

/** An inflow of cash is positive. */
const cashFlowSectionWire = z.object({
  lines: z.array(z.object({ line_code: z.string(), label: z.string(), amount: decimalSchema })),
  total: decimalSchema,
});

const cashFlowFiguresWire = datesWire.extend({
  opening_cash: decimalSchema,
  net_income: decimalSchema,
  opened_earnings: decimalSchema,
  net_surplus: decimalSchema,
  unrealised_exchange_differences: decimalSchema,
  operating: cashFlowSectionWire,
  investing: cashFlowSectionWire,
  financing: cashFlowSectionWire,
  exchange_effect_on_cash: decimalSchema,
  net_change_in_cash: decimalSchema,
  closing_cash: decimalSchema,
});

function cashFlowFiguresFrom(wire: z.output<typeof cashFlowFiguresWire>, currency: string) {
  const amount = (value: string) => trimToMinorUnit(value, currency);
  const section = (value: z.output<typeof cashFlowSectionWire>) => ({
    lines: value.lines.map((line) => ({
      lineCode: line.line_code,
      label: line.label,
      amount: amount(line.amount),
    })),
    total: amount(value.total),
  });
  return {
    ...datesFrom(wire),
    openingCash: amount(wire.opening_cash),
    netIncome: amount(wire.net_income),
    openedEarnings: amount(wire.opened_earnings),
    netSurplus: amount(wire.net_surplus),
    unrealisedExchangeDifferences: amount(wire.unrealised_exchange_differences),
    operating: section(wire.operating),
    investing: section(wire.investing),
    financing: section(wire.financing),
    exchangeEffectOnCash: amount(wire.exchange_effect_on_cash),
    netChangeInCash: amount(wire.net_change_in_cash),
    closingCash: amount(wire.closing_cash),
  };
}

/**
 * The indirect cash flow. The operating total includes the net surplus and the unrealised exchange
 * differences; `net_surplus` is `net_income` less `opened_earnings`.
 */
export const cashFlowSchema = cashFlowFiguresWire
  .extend({ ...headWire.shape, comparative: cashFlowFiguresWire.nullable() })
  .transform((wire) => {
    const currency = wire.functional_currency_code;
    return {
      ...headFrom(wire),
      ...cashFlowFiguresFrom(wire, currency),
      comparative:
        wire.comparative === null ? null : cashFlowFiguresFrom(wire.comparative, currency),
    };
  });

export type CashFlow = z.output<typeof cashFlowSchema>;
export type CashFlowFigures = NonNullable<CashFlow['comparative']>;

// --- ChangesInEquityResponse -----------------------------------------------------------------

/** One column's rows, credit positive. */
const equityRowsWire = z.object({
  opening: decimalSchema,
  surplus: decimalSchema,
  year_end_close: decimalSchema,
  appropriation: decimalSchema,
  other_movements: decimalSchema,
  closing: decimalSchema,
});

const equityFiguresWire = datesWire.extend({
  components: z.array(z.object({ line_code: z.string(), label: z.string(), rows: equityRowsWire })),
  unclosed_earnings: equityRowsWire,
  total: equityRowsWire,
});

function equityFiguresFrom(wire: z.output<typeof equityFiguresWire>, currency: string) {
  const amount = (value: string) => trimToMinorUnit(value, currency);
  const rows = (value: z.output<typeof equityRowsWire>) => ({
    opening: amount(value.opening),
    surplus: amount(value.surplus),
    yearEndClose: amount(value.year_end_close),
    appropriation: amount(value.appropriation),
    otherMovements: amount(value.other_movements),
    closing: amount(value.closing),
  });
  return {
    ...datesFrom(wire),
    components: wire.components.map((component) => ({
      lineCode: component.line_code,
      label: component.label,
      rows: rows(component.rows),
    })),
    unclosedEarnings: rows(wire.unclosed_earnings),
    total: rows(wire.total),
  };
}

/** A column per equity component, one for the earnings not yet closed into equity, and the total. */
export const changesInEquitySchema = equityFiguresWire
  .extend({ ...headWire.shape, comparative: equityFiguresWire.nullable() })
  .transform((wire) => {
    const currency = wire.functional_currency_code;
    return {
      ...headFrom(wire),
      ...equityFiguresFrom(wire, currency),
      comparative: wire.comparative === null ? null : equityFiguresFrom(wire.comparative, currency),
    };
  });

export type ChangesInEquity = z.output<typeof changesInEquitySchema>;
export type EquityFigures = NonNullable<ChangesInEquity['comparative']>;
export type EquityRows = EquityFigures['total'];
