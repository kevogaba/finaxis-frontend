import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { PostedJournalLine } from '@/modules/accounting/posted-journals/posted-contract';
import { JournalLinesTable, type JournalTableLine } from './journal-lines-table';

const CASH_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b01';
const RENT = { accountCode: '5100', accountName: 'Rent' };

function line(overrides: Partial<JournalTableLine>): JournalTableLine {
  return {
    lineNumber: 1,
    accountCode: '1000',
    accountName: 'Cash',
    side: 'DEBIT',
    amount: '10.00',
    currencyCode: 'KES',
    narrative: null,
    functionalPerUnitRate: null,
    functionalAmount: null,
    ...overrides,
  };
}

function renderTable(lines: JournalTableLine[], functionalCurrency: string | null = 'KES') {
  renderWithProviders(<JournalLinesTable lines={lines} functionalCurrency={functionalCurrency} />);
  return screen.getByRole('table', { name: 'Journal lines' });
}

describe('JournalLinesTable', () => {
  it('puts each amount in its side column with its currency', () => {
    const table = renderTable([
      line({ lineNumber: 1, side: 'DEBIT', amount: '125.50' }),
      line({ lineNumber: 2, side: 'CREDIT', amount: '125.50', ...RENT }),
    ]);

    const [, debitRow = table, creditRow = table] = within(table).getAllByRole('row');
    const debitCells = within(debitRow).getAllByRole('cell');
    const creditCells = within(creditRow).getAllByRole('cell');
    // No., Account, Narrative, Debit, Credit, Rate, Functional amount
    expect(debitCells[3]).toHaveTextContent('KES 125.50');
    expect(debitCells[4]).toHaveTextContent('');
    expect(creditCells[3]).toHaveTextContent('');
    expect(creditCells[4]).toHaveTextContent('KES 125.50');
  });

  it('totals 98765432109876543.21 exactly and says Balanced', () => {
    const table = renderTable([
      line({ side: 'DEBIT', amount: '98765432109876543.21' }),
      line({ lineNumber: 2, side: 'CREDIT', amount: '98765432109876543.21', ...RENT }),
    ]);

    const rows = within(table).getAllByRole('row');
    const totalsRow = rows.at(-1) ?? table;
    expect(within(totalsRow).getAllByRole('cell')[1]).toHaveTextContent(
      'KES 98,765,432,109,876,543.21',
    );
    expect(within(totalsRow).getAllByRole('cell')[2]).toHaveTextContent(
      'KES 98,765,432,109,876,543.21',
    );
    expect(screen.getByText('Balanced')).toBeInTheDocument();
  });

  it('says Out of balance by 10.00', () => {
    renderTable([
      line({ side: 'DEBIT', amount: '110.00' }),
      line({ lineNumber: 2, side: 'CREDIT', amount: '100.00', ...RENT }),
    ]);

    expect(screen.getByText(/Out of balance by KES 10\.00/)).toBeInTheDocument();
  });

  it('says totals appear when a USD line has no rate', () => {
    renderTable([
      line({ side: 'DEBIT', amount: '10.00', currencyCode: 'USD' }),
      line({ lineNumber: 2, side: 'CREDIT', amount: '10.00', ...RENT }),
    ]);

    expect(
      screen.getByText('Totals appear when every foreign-currency line has its rate.'),
    ).toBeInTheDocument();
  });

  it('shows the account code and name, and Not converted for a line without a functional amount', () => {
    const table = renderTable([line({ currencyCode: 'USD', amount: '4.00' })], null);

    expect(within(table).getByText('1000 · Cash')).toBeInTheDocument();
    expect(within(table).getByText('Not converted')).toBeInTheDocument();
  });

  it('says which line settles at the carrying value', () => {
    const table = renderTable([line({ settlesAtCarrying: true }), line({ lineNumber: 2 })]);
    expect(within(table).getAllByText('Settles at the carrying value')).toHaveLength(1);
  });

  it("shows a line's sub-ledger reference under its narrative", () => {
    const table = renderTable([
      line({ narrative: 'Rent for July', subledgerReference: 'INV-0007' }),
    ]);

    expect(within(table).getByText('Rent for July')).toBeInTheDocument();
    expect(within(table).getByText('Sub-ledger reference: INV-0007')).toBeInTheDocument();
  });

  it('accepts posted lines and says Balanced in KES', () => {
    const posted = (overrides: Partial<PostedJournalLine>): PostedJournalLine => ({
      lineNumber: 1,
      accountId: CASH_ID,
      accountCode: '1000',
      accountName: 'Cash',
      side: 'DEBIT',
      amount: '1000.00',
      currencyCode: 'KES',
      functionalAmount: '1000.00',
      functionalCurrencyCode: 'KES',
      functionalPerUnitRate: '1',
      narrative: null,
      subledgerReference: null,
      sourceModule: 'accounting',
      ...overrides,
    });
    const table = renderTable([posted({}), posted({ lineNumber: 2, side: 'CREDIT', ...RENT })]);

    expect(screen.getByText('Balanced')).toBeInTheDocument();
    const totalsRow = within(table).getAllByRole('row').at(-1) ?? table;
    expect(within(totalsRow).getAllByRole('cell')[1]).toHaveTextContent('KES 1,000.00');
  });
});
