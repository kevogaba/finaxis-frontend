import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { balanceSheetSchema } from '../report-contract';
import { renderWithProviders } from '@/test/test-utils';
import { BalanceSheetView } from './balance-sheet-view';

const CASH_ID = '0196c8a2-7d2f-7b1e-8a55-000000000101';
const DEPOSITS_ID = '0196c8a2-7d2f-7b1e-8a55-000000000201';
const EARNINGS = 'Current earnings (profit since the first posting; no year-end close yet)';

// Assets 98,765,432,110,379,258.21 = liabilities 98,765,432,110,245,043.21 + current earnings 134,215.00.
const sheet = balanceSheetSchema.parse({
  functional_currency_code: 'KES',
  branch_id: null,
  as_of_date: '07-09-2026',
  assets: {
    section: 'ASSETS',
    total: '98765432110379258.210000',
    lines: [
      {
        account_id: CASH_ID,
        account_code: '1000-1.2',
        account_name: 'Savings at bank',
        account_class: 'ASSET',
        parent_account_id: null,
        depth: 3,
        signed_amount: '98765432110379258.210000',
        amount: '98765432110379258.210000',
        account_currency_code: 'KES',
        account_currency_signed_amount: '98765432110379258.210000',
        account_currency_amount: '98765432110379258.210000',
      },
    ],
  },
  liabilities: {
    section: 'LIABILITIES',
    total: '98765432110245043.210000',
    lines: [
      {
        account_id: DEPOSITS_ID,
        account_code: '2000-3.1',
        account_name: 'Savings deposits',
        account_class: 'LIABILITY',
        parent_account_id: null,
        depth: 3,
        signed_amount: '-98765432110245043.210000',
        amount: '98765432110245043.210000',
        account_currency_code: 'KES',
        account_currency_signed_amount: '-98765432110245043.210000',
        account_currency_amount: '98765432110245043.210000',
      },
    ],
  },
  equity: { section: 'EQUITY', total: '0', lines: [] },
  current_earnings: '134215.000000',
  total_assets: '98765432110379258.210000',
  total_liabilities_and_equity: '98765432110379258.210000',
  balanced: true,
});

const ledgerHref = (accountId: string) =>
  `/accounting/reports/ledger/${accountId}?from=2026-01-01&to=2026-09-07`;

describe('BalanceSheetView', () => {
  it('Total assets and Total liabilities and equity both read KES 98,765,432,110,379,258.21 with Balanced', () => {
    const { container } = renderWithProviders(
      <BalanceSheetView sheet={sheet} ledgerHref={ledgerHref} />,
    );

    const summary = container.querySelector('dl');
    expect(summary).not.toBeNull();
    const list = within(summary as HTMLElement);
    expect(list.getByText('Total assets').nextSibling).toHaveTextContent(
      'KES 98,765,432,110,379,258.21',
    );
    expect(list.getByText('Total liabilities and equity').nextSibling).toHaveTextContent(
      'KES 98,765,432,110,379,258.21',
    );
    expect(list.getByText('Balanced')).toBeInTheDocument();
  });

  it('equity shows No equity balances. then Current earnings KES 134,215.00', () => {
    renderWithProviders(<BalanceSheetView sheet={sheet} ledgerHref={ledgerHref} />);

    const table = screen.getByRole('table', { name: 'Equity' });
    const rows = within(table)
      .getAllByRole('row')
      .map((row) => row.textContent);
    const empty = rows.findIndex((text) => text.includes('No equity balances.'));
    const earnings = rows.findIndex((text) => text.includes(EARNINGS));
    expect(empty).toBeGreaterThan(-1);
    expect(earnings).toBeGreaterThan(empty);
    expect(rows[earnings]).toMatch(/KES\s134,215\.00/);
  });

  it('Total equity adds current earnings to the equity accounts, so it matches the summary', () => {
    renderWithProviders(<BalanceSheetView sheet={sheet} ledgerHref={ledgerHref} />);

    const table = screen.getByRole('table', { name: 'Equity' });
    const footer = within(table)
      .getAllByRole('row')
      .map((row) => row.textContent)
      .find((text) => text.startsWith('Total equity'));
    expect(footer).toMatch(/KES\s134,215\.00/);
  });

  it("a liability's presented amount is positive", () => {
    renderWithProviders(<BalanceSheetView sheet={sheet} ledgerHref={ledgerHref} />);

    const table = screen.getByRole('table', { name: 'Liabilities' });
    const row = within(table).getByRole('row', { name: /2000-3\.1/ });
    const amount = row.lastElementChild as HTMLElement;
    expect(amount).toHaveTextContent('KES 98,765,432,110,245,043.21');
    expect(amount.textContent).not.toContain('-');
  });
});
