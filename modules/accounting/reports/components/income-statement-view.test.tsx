import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { incomeStatementSchema } from '../report-contract';
import { renderWithProviders } from '@/test/test-utils';
import { IncomeStatementView } from './income-statement-view';

const INTEREST_ID = '0196c8a2-7d2f-7b1e-8a55-000000000401';

function statementWire(
  netIncome: string,
  expenseLines: unknown[] = [],
  comparative: unknown = null,
  booksOpenedOn: string | null = null,
) {
  return {
    functional_currency_code: 'KES',
    books_opened_on: booksOpenedOn,
    branch_id: null,
    fiscal_period_id: null,
    from_date: '01-01-2026',
    to_date: '07-09-2026',
    covers_from: '01-01-2026',
    income: {
      section: 'INCOME',
      total: '134215.000000',
      lines: [
        {
          account_id: INTEREST_ID,
          account_code: '4000-1.2',
          account_name: 'Loan interest income',
          account_class: 'INCOME',
          parent_account_id: null,
          depth: 3,
          signed_amount: '-134215.000000',
          amount: '134215.000000',
        },
      ],
    },
    expenses: {
      section: 'EXPENSES',
      total: expenseLines.length === 0 ? '0' : '500.000000',
      lines: expenseLines,
    },
    net_income: netIncome,
    comparative,
  };
}

const ledgerHref = (accountId: string) =>
  `/accounting/reports/ledger/${accountId}?from=2026-01-01&to=2026-09-07`;

describe('IncomeStatementView', () => {
  it('shows the net income in the currency the statement names', () => {
    const statement = incomeStatementSchema.parse(statementWire('134215.000000'));
    renderWithProviders(<IncomeStatementView statement={statement} ledgerHref={ledgerHref} />);

    const net = screen.getByText('Net income').closest('dl');
    expect(net).not.toBeNull();
    expect(within(net as HTMLElement).getByText('KES 134,215.00')).toBeInTheDocument();
  });

  it('a negative net reads Net loss with the magnitude', () => {
    const statement = incomeStatementSchema.parse(statementWire('-500.000000'));
    renderWithProviders(<IncomeStatementView statement={statement} ledgerHref={ledgerHref} />);

    const net = screen.getByText('Net loss').closest('dl');
    expect(net).not.toBeNull();
    expect(within(net as HTMLElement).getByText('KES 500.00')).toBeInTheDocument();
    expect(screen.queryByText('Net income')).not.toBeInTheDocument();
  });

  it('an empty expenses section reads No expenses in this window.', () => {
    const statement = incomeStatementSchema.parse(statementWire('134215.000000'));
    renderWithProviders(<IncomeStatementView statement={statement} ledgerHref={ledgerHref} />);

    const table = screen.getByRole('table', { name: 'Expenses' });
    expect(within(table).getByText('No expenses in this window.')).toBeInTheDocument();
  });

  it('sets the statement a year earlier in a second column, its loss named', () => {
    const figures = statementWire('-20.000000');
    const statement = incomeStatementSchema.parse(
      statementWire('134215.000000', [], {
        ...figures,
        from_date: '01-01-2025',
        to_date: '07-09-2025',
        income: { section: 'INCOME', total: '0', lines: [] },
      }),
    );
    renderWithProviders(<IncomeStatementView statement={statement} ledgerHref={ledgerHref} />);

    const income = within(screen.getByRole('table', { name: 'Income' }));
    expect(income.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
      'Account',
      '1 Jan 2026 to 7 Sep 2026',
      '1 Jan 2025 to 7 Sep 2025',
    ]);
    expect(income.getByRole('row', { name: /4000-1\.2/ }).lastElementChild).toHaveTextContent(
      'KES 0.00',
    );
    expect(screen.getByText('Net income').nextSibling).toHaveTextContent('KES 134,215.00');
    expect(screen.getByText('Net loss, 1 Jan 2025 to 7 Sep 2025').nextSibling).toHaveTextContent(
      'KES 20.00',
    );
  });

  it('says so when nothing was posted a year earlier', () => {
    const nil = { total: '0', lines: [] };
    const statement = incomeStatementSchema.parse(
      statementWire('134215.000000', [], {
        fiscal_period_id: null,
        from_date: '01-01-2025',
        to_date: '07-09-2025',
        covers_from: '01-01-2025',
        income: { section: 'INCOME', ...nil },
        expenses: { section: 'EXPENSES', ...nil },
        net_income: '0',
      }),
    );
    renderWithProviders(<IncomeStatementView statement={statement} ledgerHref={ledgerHref} />);

    expect(
      screen.getByText(
        'There are no figures for 1 Jan 2025 to 7 Sep 2025. Your books may not have been open then.',
      ),
    ).toBeInTheDocument();
  });

  it('says when the books opened instead, once opening balances are posted', () => {
    const nil = { total: '0', lines: [] };
    const statement = incomeStatementSchema.parse(
      statementWire(
        '134215.000000',
        [],
        {
          fiscal_period_id: null,
          from_date: '01-01-2025',
          to_date: '07-09-2025',
          covers_from: null,
          income: { section: 'INCOME', ...nil },
          expenses: { section: 'EXPENSES', ...nil },
          net_income: '0',
        },
        '31-12-2025',
      ),
    );
    renderWithProviders(<IncomeStatementView statement={statement} ledgerHref={ledgerHref} />);

    expect(screen.getByRole('note')).toHaveTextContent(
      'Your books opened on 31 Dec 2025, so there are no movements for 1 Jan 2025 to 7 Sep 2025.',
    );
  });
});
