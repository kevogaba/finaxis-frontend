import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { StatementSectionTable } from './statement-section-table';

const CASH_ID = '0196c8a2-7d2f-7b1e-8a55-000000000101';
const USD_ID = '0196c8a2-7d2f-7b1e-8a55-000000000102';

const ledgerHref = (accountId: string) =>
  `/accounting/reports/ledger/${accountId}?from=2026-01-01&to=2026-09-07`;

const lines = [
  {
    accountId: CASH_ID,
    accountCode: '1000-1.2',
    accountName: 'Savings at bank',
    amount: '1000.00',
  },
  {
    accountId: USD_ID,
    accountCode: '1000-3.2',
    accountName: 'USD operating account',
    amount: '129500.00',
    ownCurrency: { code: 'USD', amount: '1000.00' },
  },
];

describe('StatementSectionTable', () => {
  it('the table scrolls inside a labelled region a keyboard can reach', () => {
    renderWithProviders(
      <StatementSectionTable
        caption="Assets"
        lines={lines}
        total="130500.00"
        totalLabel="Total assets"
        emptyText="No assets balances."
        currency="KES"
        ledgerHref={ledgerHref}
      />,
    );

    expect(screen.getByRole('region', { name: 'Assets table' })).toHaveAttribute('tabindex', '0');
  });

  it('the screen-reader caption is a 1 px box, so it cannot widen a page that does not scroll', () => {
    const { container } = renderWithProviders(
      <StatementSectionTable
        caption="Assets"
        lines={lines}
        total="130500.00"
        totalLabel="Total assets"
        emptyText="No assets balances."
        currency="KES"
        ledgerHref={ledgerHref}
      />,
    );

    expect(container.querySelector('caption')).toHaveStyle({ width: '1px', height: '1px' });
  });

  it('renders the caption, rows in the given order and the total in tfoot', () => {
    const { container } = renderWithProviders(
      <StatementSectionTable
        caption="Assets"
        lines={lines}
        total="130500.00"
        totalLabel="Total assets"
        emptyText="No assets balances."
        currency="KES"
        ledgerHref={ledgerHref}
      />,
    );

    const table = screen.getByRole('table', { name: 'Assets' });
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('1000-1.2');
    expect(rows[2]).toHaveTextContent('1000-3.2');

    const foot = container.querySelector('tfoot');
    expect(foot).not.toBeNull();
    expect(
      within(foot as HTMLElement).getByRole('rowheader', { name: 'Total assets' }),
    ).toBeVisible();
    expect(foot).toHaveTextContent('KES 130,500.00');
  });

  it('an empty section shows its empty text', () => {
    renderWithProviders(
      <StatementSectionTable
        caption="Equity"
        lines={[]}
        total="0"
        totalLabel="Total equity"
        emptyText="No equity balances."
        currency="KES"
        ledgerHref={ledgerHref}
      />,
    );

    const table = screen.getByRole('table', { name: 'Equity' });
    expect(within(table).getByText('No equity balances.')).toBeInTheDocument();
    expect(within(table).getByText('KES 0.00')).toBeInTheDocument();
  });

  it('an extra row (current earnings) sits before the total', () => {
    const { container } = renderWithProviders(
      <StatementSectionTable
        caption="Equity"
        lines={[]}
        total="0"
        totalLabel="Total equity"
        emptyText="No equity balances."
        currency="KES"
        extraRows={[
          {
            label: 'Current earnings (profit not yet closed to retained earnings)',
            amount: '134215.00',
          },
        ]}
        ledgerHref={ledgerHref}
      />,
    );

    const table = screen.getByRole('table', { name: 'Equity' });
    const rowTexts = within(table)
      .getAllByRole('row')
      .map((row) => row.textContent);
    const earnings = rowTexts.findIndex((text) => text.includes('Current earnings'));
    const emptyRow = rowTexts.findIndex((text) => text.includes('No equity balances.'));
    expect(emptyRow).toBeGreaterThan(-1);
    expect(earnings).toBeGreaterThan(emptyRow);
    expect(rowTexts[earnings]).toMatch(/KES\s134,215\.00/);
    expect(container.querySelector('tfoot')).toHaveTextContent('Total equity');
    expect(rowTexts.length - 1).toBeGreaterThan(earnings);
  });

  it('a foreign line shows In USD: USD 1,000.00', () => {
    renderWithProviders(
      <StatementSectionTable
        caption="Assets"
        lines={lines}
        total="130500.00"
        totalLabel="Total assets"
        emptyText="No assets balances."
        currency="KES"
        ledgerHref={ledgerHref}
      />,
    );

    expect(screen.getByText('In USD: USD 1,000.00')).toBeInTheDocument();
  });

  it('links the account code to its ledger and marks the account cell as a row header', () => {
    renderWithProviders(
      <StatementSectionTable
        caption="Assets"
        lines={lines}
        total="130500.00"
        totalLabel="Total assets"
        emptyText="No assets balances."
        currency={null}
        ledgerHref={ledgerHref}
      />,
    );

    const table = screen.getByRole('table', { name: 'Assets' });
    expect(within(table).getByRole('link', { name: '1000-1.2' })).toHaveAttribute(
      'href',
      ledgerHref(CASH_ID),
    );
    expect(within(table).getByRole('rowheader', { name: /1000-1\.2/ })).toBeInTheDocument();
    expect(table).toHaveTextContent('1,000.00');
  });

  it('with a year earlier, a foreign account shows both own-currency amounts', () => {
    renderWithProviders(
      <StatementSectionTable
        caption="Assets"
        lines={[
          {
            accountId: USD_ID,
            accountCode: '1000-3.2',
            accountName: 'USD operating account',
            amount: '129500.00',
            comparativeAmount: '90000.00',
            ownCurrency: { code: 'USD', amount: '1000.00', comparative: '900.00' },
          },
        ]}
        total="129500.00"
        totalLabel="Total assets"
        emptyText="No assets balances."
        currency="KES"
        comparison={{
          amountLabel: '7 Sep 2026',
          comparativeLabel: '7 Sep 2025',
          total: '90000.00',
        }}
        ledgerHref={ledgerHref}
      />,
    );

    const row = within(screen.getByRole('table', { name: 'Assets' })).getByRole('row', {
      name: /1000-3\.2/,
    });
    expect(row).toHaveTextContent('In USD: USD 1,000.00, a year earlier USD 900.00');
    expect(row.lastElementChild).toHaveTextContent('KES 90,000.00');
  });
});
