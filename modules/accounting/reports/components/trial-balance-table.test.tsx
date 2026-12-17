import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { trialBalanceSchema, type TrialBalance } from '../report-contract';
import { TrialBalanceTable } from './trial-balance-table';

const SAVINGS = '0196c8a2-7d2f-7b1e-8a55-0000000000a1';
const DEPOSITS = '0196c8a2-7d2f-7b1e-8a55-0000000000b2';
const USD_ACCOUNT = '0196c8a2-7d2f-7b1e-8a55-0000000000c3';
const TOTAL = '98765432110379258.210000';

const ledgerHref = (accountId: string) =>
  `/accounting/reports/ledger/${accountId}?from=2026-01-01&to=2026-09-07`;

function report(lines: unknown[] = []): TrialBalance {
  return trialBalanceSchema.parse({
    functional_currency_code: 'KES',
    branch_id: null,
    fiscal_period_id: null,
    from_date: '01-01-2026',
    to_date: '07-09-2026',
    lines,
    total_debit: TOTAL,
    total_credit: TOTAL,
    balanced: true,
  });
}

const SAVINGS_LINE = {
  account_id: SAVINGS,
  account_code: '1000-1.2',
  account_name: 'Savings account',
  account_class: 'ASSET',
  opening_signed: '0',
  debit_movement: '129500.000000',
  credit_movement: '0',
  closing_signed: '129500.000000',
  closing_debit: '129500.000000',
  closing_credit: '0',
  account_currency_code: 'KES',
  account_currency_opening_signed: '0',
  account_currency_debit_movement: '129500.000000',
  account_currency_credit_movement: '0',
  account_currency_closing_signed: '129500.000000',
};

const DEPOSITS_LINE = {
  account_id: DEPOSITS,
  account_code: '2000-3.1',
  account_name: 'Member deposits',
  account_class: 'LIABILITY',
  opening_signed: '-500.000000',
  debit_movement: '0',
  credit_movement: '0',
  closing_signed: '-500.000000',
  closing_debit: '0',
  closing_credit: '500.000000',
  account_currency_code: 'KES',
  account_currency_opening_signed: '-500.000000',
  account_currency_debit_movement: '0',
  account_currency_credit_movement: '0',
  account_currency_closing_signed: '-500.000000',
};

const USD_LINE = {
  account_id: USD_ACCOUNT,
  account_code: '1000-3.2',
  account_name: 'USD operating account',
  account_class: 'ASSET',
  opening_signed: '0',
  debit_movement: '129500.000000',
  credit_movement: '0',
  closing_signed: '129500.000000',
  closing_debit: '129500.000000',
  closing_credit: '0',
  account_currency_code: 'USD',
  account_currency_opening_signed: '0.000000',
  account_currency_debit_movement: '1000.000000',
  account_currency_credit_movement: '0.000000',
  account_currency_closing_signed: '1000.000000',
};

function tableOf(container: HTMLElement): HTMLElement {
  const table = container.querySelector('table');
  if (!table) throw new Error('no table');
  return table;
}

function footOf(container: HTMLElement): HTMLElement {
  const foot = container.querySelector('tfoot');
  if (!foot) throw new Error('no tfoot');
  return foot;
}

describe('TrialBalanceTable', () => {
  it('the screen-reader caption is a 1 px box, so it cannot widen a page that does not scroll', () => {
    const { container } = renderWithProviders(
      <TrialBalanceTable report={report([SAVINGS_LINE])} ledgerHref={ledgerHref} />,
    );

    expect(container.querySelector('caption')).toHaveStyle({ width: '1px', height: '1px' });
  });

  it('links each code to the ledger href', () => {
    renderWithProviders(
      <TrialBalanceTable report={report([SAVINGS_LINE, DEPOSITS_LINE])} ledgerHref={ledgerHref} />,
    );

    expect(screen.getByRole('link', { name: '1000-1.2' })).toHaveAttribute(
      'href',
      ledgerHref(SAVINGS),
    );
    expect(screen.getByRole('link', { name: '2000-3.1' })).toHaveAttribute(
      'href',
      ledgerHref(DEPOSITS),
    );
  });

  it('shows a credit opening as Cr, and the closing columns with a blank zero side', () => {
    const { container } = renderWithProviders(
      <TrialBalanceTable report={report([DEPOSITS_LINE])} ledgerHref={ledgerHref} />,
    );

    const row = within(tableOf(container)).getByRole('row', { name: /2000-3\.1/ });
    expect(within(row).getByText('KES 500.00 Cr')).toBeInTheDocument();
    const cells = within(row).getAllByRole('cell');
    // Opening, debit, credit, closing debit, closing credit: the closing debit stays blank.
    expect(cells[cells.length - 2]).toHaveTextContent('');
    expect(cells[cells.length - 1]).toHaveTextContent('KES 500.00');
  });

  it('totals 98,765,432,110,379,258.21 in both footer cells with a Balanced chip in tfoot', () => {
    const { container } = renderWithProviders(
      <TrialBalanceTable report={report([SAVINGS_LINE])} ledgerHref={ledgerHref} />,
    );

    const foot = within(footOf(container));
    expect(foot.getAllByText('KES 98,765,432,110,379,258.21')).toHaveLength(2);
    expect(foot.getByText('Balanced')).toBeInTheDocument();
    expect(foot.getByRole('rowheader', { name: 'Totals' })).toBeInTheDocument();
  });

  it('a USD line shows In USD: opening, closing and the own-currency balance', () => {
    renderWithProviders(<TrialBalanceTable report={report([USD_LINE])} ledgerHref={ledgerHref} />);

    // The currency symbol follows the runtime's locale data (`US$` here), so the figures are asserted.
    expect(
      screen.getByText(/^In USD: opening .*0\.00, closing .*1,000\.00 Dr$/),
    ).toBeInTheDocument();
  });

  it('the account cell is a row header', () => {
    const { container } = renderWithProviders(
      <TrialBalanceTable report={report([SAVINGS_LINE])} ledgerHref={ledgerHref} />,
    );

    expect(
      within(tableOf(container)).getByRole('rowheader', { name: /1000-1\.2/ }),
    ).toBeInTheDocument();
  });

  it('shows the empty state when nothing was posted or carried', () => {
    renderWithProviders(<TrialBalanceTable report={report()} ledgerHref={ledgerHref} />);

    expect(screen.getByText('Nothing was posted or carried in this window.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).toBeNull();
  });
});
