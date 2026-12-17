import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { incomeStatementSchema } from '../report-contract';
import { renderWithProviders } from '@/test/test-utils';
import { IncomeStatementView } from './income-statement-view';

const INTEREST_ID = '0196c8a2-7d2f-7b1e-8a55-000000000401';

function statementWire(netIncome: string, expenseLines: unknown[] = []) {
  return {
    branch_id: null,
    fiscal_period_id: null,
    from_date: '01-01-2026',
    to_date: '07-09-2026',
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
  };
}

const ledgerHref = (accountId: string) =>
  `/accounting/reports/ledger/${accountId}?from=2026-01-01&to=2026-09-07`;

describe('IncomeStatementView', () => {
  it('Net income 134,215.00 with the functional-currency note when the currency is unknown', () => {
    const statement = incomeStatementSchema.parse(statementWire('134215.000000'));
    renderWithProviders(
      <IncomeStatementView statement={statement} currency={null} ledgerHref={ledgerHref} />,
    );

    const net = screen.getByText('Net income').closest('dl');
    expect(net).not.toBeNull();
    expect(within(net as HTMLElement).getByText('134,215.00')).toBeInTheDocument();
    expect(
      screen.getByText("Amounts are in the organisation's functional currency."),
    ).toBeInTheDocument();
  });

  it('a negative net reads Net loss with the magnitude', () => {
    const statement = incomeStatementSchema.parse(statementWire('-500.000000'));
    renderWithProviders(
      <IncomeStatementView statement={statement} currency="KES" ledgerHref={ledgerHref} />,
    );

    const net = screen.getByText('Net loss').closest('dl');
    expect(net).not.toBeNull();
    expect(within(net as HTMLElement).getByText('KES 500.00')).toBeInTheDocument();
    expect(screen.queryByText('Net income')).not.toBeInTheDocument();
  });

  it('an empty expenses section reads No expenses in this window.', () => {
    const statement = incomeStatementSchema.parse(statementWire('134215.000000'));
    renderWithProviders(
      <IncomeStatementView statement={statement} currency="KES" ledgerHref={ledgerHref} />,
    );

    const table = screen.getByRole('table', { name: 'Expenses' });
    expect(within(table).getByText('No expenses in this window.')).toBeInTheDocument();
  });
});
