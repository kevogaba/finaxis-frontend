import { describe, expect, it } from 'vitest';
import { cashFlowSchema, changesInEquitySchema } from './classified-contract';
import {
  cashFlowFiguresWire,
  cashFlowWire,
  equityFiguresWire,
  equityWire,
} from '@/test/classified-statement-fixtures';

describe('cashFlowSchema', () => {
  it('maps the figures and trims them to the functional currency', () => {
    expect(cashFlowSchema.parse(cashFlowWire())).toMatchObject({
      functionalCurrencyCode: 'KES',
      languageCode: 'en',
      fromDate: '01-01-2027',
      coversFrom: '01-01-2027',
      booksOpenedOn: null,
      openingCash: '1000.00',
      netSurplus: '500.00',
      unrealisedExchangeDifferences: '-20.00',
      operating: {
        lines: [{ lineCode: 'CF_LOANS', label: 'Change in member loans', amount: '-300.00' }],
        total: '180.00',
      },
      netChangeInCash: '150.00',
      closingCash: '1150.00',
      comparative: null,
    });
  });

  it('maps a year earlier, whose window may cover no day', () => {
    const { comparative } = cashFlowSchema.parse(
      cashFlowWire({
        comparative: cashFlowFiguresWire({ covers_from: null, books_opened_on: '31-12-2026' }),
      }),
    );
    expect(comparative).toMatchObject({
      coversFrom: null,
      booksOpenedOn: '31-12-2026',
      closingCash: '1150.00',
    });
  });

  it('refuses a response without comparative', () => {
    const { comparative: _dropped, ...rest } = cashFlowWire();
    expect(cashFlowSchema.safeParse(rest).success).toBe(false);
  });
});

describe('changesInEquitySchema', () => {
  it('maps a column per component, the unclosed earnings and the total, for both years', () => {
    const statement = changesInEquitySchema.parse(equityWire({ comparative: equityFiguresWire() }));
    expect(statement.components).toEqual([
      {
        lineCode: 'EQ_SHARES',
        label: 'Member share capital',
        rows: {
          opening: '700.00',
          surplus: '0',
          yearEndClose: '0',
          appropriation: '0',
          otherMovements: '0',
          closing: '700.00',
        },
      },
    ]);
    expect(statement.unclosedEarnings.surplus).toBe('500.00');
    expect(statement.total.closing).toBe('1200.00');
    expect(statement.comparative?.total.closing).toBe('1200.00');
  });
});
