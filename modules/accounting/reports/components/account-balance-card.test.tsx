import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { AccountBalance } from '../report-contract';
import { AccountBalanceCard } from './account-balance-card';

const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
const HEAD_OFFICE = '0196c8a2-7d2f-7b1e-8a55-000000000001';
const LEDGER_HREF = `/accounting/reports/ledger/${ACCOUNT_ID}`;

function balance(overrides: Partial<AccountBalance> = {}): AccountBalance {
  return {
    accountId: ACCOUNT_ID,
    branchId: null,
    asOfDate: '07-09-2026',
    functionalCurrencyCode: 'KES',
    balanceSigned: '98765432110249758.21',
    accountCurrencyCode: 'KES',
    accountCurrencyBalanceSigned: '98765432110249758.21',
    ...overrides,
  };
}

function renderCard(props: {
  balance: AccountBalance | null;
  failure?: 'noBusinessDate' | 'unavailable' | null;
  branchLabel?: string;
  ledgerHref?: string;
}) {
  renderWithProviders(
    <AccountBalanceCard
      balance={props.balance}
      failure={props.failure ?? null}
      branchLabel={props.branchLabel ?? 'All branches'}
      ledgerHref={props.ledgerHref ?? LEDGER_HREF}
    />,
  );
}

describe('AccountBalanceCard', () => {
  it('shows the balance as KES 98,765,432,110,249,758.21 Dr as of 7 September 2026', () => {
    renderCard({ balance: balance() });

    expect(screen.getByRole('heading', { name: 'Balance' })).toBeInTheDocument();
    expect(screen.getByText(/98,765,432,110,249,758\.21 Dr/)).toBeInTheDocument();
    expect(screen.getByText(/7 September 2026/)).toBeInTheDocument();
    expect(screen.getByText(/today's business date/)).toBeInTheDocument();
  });

  it('a USD account also shows Balance in USD', () => {
    renderCard({
      balance: balance({
        accountCurrencyCode: 'USD',
        accountCurrencyBalanceSigned: '1000.00',
      }),
    });

    expect(screen.getByText('Balance in USD')).toBeInTheDocument();
    expect(screen.getByText(/1,000\.00 Dr/)).toBeInTheDocument();
  });

  it('the business-date failure sentence', () => {
    renderCard({ balance: null, failure: 'noBusinessDate' });

    expect(
      screen.getByText("The balance can't be read until the organisation's business date is set."),
    ).toBeInTheDocument();
  });

  it('the generic failure sentence when the read is unavailable', () => {
    renderCard({ balance: null, failure: 'unavailable' });

    expect(screen.getByText("The balance can't be read right now.")).toBeInTheDocument();
  });

  it('Open ledger links with branch_id for a scoped balance', () => {
    const scopedHref = `${LEDGER_HREF}?branch_id=${HEAD_OFFICE}`;
    renderCard({
      balance: balance({ branchId: HEAD_OFFICE }),
      branchLabel: 'Head Office',
      ledgerHref: scopedHref,
    });

    expect(screen.getByRole('link', { name: 'Open ledger' })).toHaveAttribute('href', scopedHref);
    expect(screen.getByText('Head Office')).toBeInTheDocument();
  });
});
