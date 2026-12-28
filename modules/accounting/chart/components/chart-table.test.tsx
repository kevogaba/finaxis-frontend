import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { GlAccount } from '../chart-contract';
import { ChartTable } from './chart-table';

const LONG_NAME =
  'Accrued interest receivable on rural cooperative savings and share capital loans (restated)';

function account(overrides: Partial<GlAccount>): GlAccount {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    code: '1000',
    name: 'Cash at bank',
    accountClass: 'ASSET',
    usage: 'POSTABLE',
    status: 'ACTIVE',
    normalBalance: 'DEBIT',
    parentAccountId: null,
    description: null,
    isContraAccount: false,
    manualPostingAllowed: true,
    isControlAccount: false,
    controlSubledgerKind: null,
    currencyCode: 'KES',
    designation: null,
    balanceWatch: null,
    isMonetary: true,
    statusReason: null,
    rowVersion: 1,
    createdBy: null,
    submittedBy: null,
    approvedBy: null,
    ...overrides,
  };
}

const ACCOUNTS: GlAccount[] = [
  account({}),
  account({
    id: '22222222-2222-4222-8222-222222222222',
    code: 'LOANS.2_A-1',
    name: LONG_NAME,
    accountClass: 'ASSET',
    usage: 'POSTABLE',
    status: 'PENDING_APPROVAL',
    isControlAccount: true,
    controlSubledgerKind: 'LOAN_PRINCIPAL',
    currencyCode: 'USD',
  }),
  account({
    id: '33333333-3333-4333-8333-333333333333',
    code: '9999',
    name: 'Legacy suspense',
    accountClass: 'LIABILITY',
    usage: 'HEADER',
    status: 'SOMETHING_NEW',
  }),
];

describe('ChartTable', () => {
  it('renders a row per account with its class, usage, status and currency', () => {
    renderWithProviders(<ChartTable accounts={ACCOUNTS} />);
    const table = screen.getByRole('table', { name: 'Chart of accounts' });
    // One header row plus one per account.
    expect(within(table).getAllByRole('row')).toHaveLength(ACCOUNTS.length + 1);

    const first = within(table).getByRole('row', { name: /Cash at bank/ });
    expect(within(first).getByText('1000')).toBeInTheDocument();
    expect(within(first).getByText('Cash at bank')).toBeInTheDocument();
    expect(within(first).getByText('Asset')).toBeInTheDocument();
    expect(within(first).getByText('Postable')).toBeInTheDocument();
    expect(within(first).getByText('Active')).toBeInTheDocument();
    expect(within(first).getByText('KES')).toBeInTheDocument();
  });

  it('links each code to its record', () => {
    renderWithProviders(<ChartTable accounts={ACCOUNTS} />);
    expect(screen.getByRole('link', { name: '1000' })).toHaveAttribute(
      'href',
      '/accounting/accounts/11111111-1111-4111-8111-111111111111',
    );
    expect(screen.getByRole('link', { name: 'LOANS.2_A-1' })).toHaveAttribute(
      'href',
      '/accounting/accounts/22222222-2222-4222-8222-222222222222',
    );
  });

  it('shows the control sub-ledger kind for a control account and No for the others', () => {
    renderWithProviders(<ChartTable accounts={ACCOUNTS} />);
    const table = screen.getByRole('table', { name: 'Chart of accounts' });
    expect(within(table).getByText('Yes: Loan principal')).toBeInTheDocument();
    expect(within(table).getAllByText('No')).toHaveLength(2);
  });

  it('names an unknown status as Unknown (VALUE), never blank', () => {
    renderWithProviders(<ChartTable accounts={ACCOUNTS} />);
    expect(screen.getByText('Unknown (SOMETHING_NEW)')).toBeInTheDocument();
  });

  it('truncates a long name and keeps the full value in its title', () => {
    renderWithProviders(<ChartTable accounts={ACCOUNTS} />);
    expect(screen.getByText(LONG_NAME)).toHaveAttribute('title', LONG_NAME);
  });

  // A long code wraps inside its column (no truncation, no ellipsis), so the full code is read.
  it('wraps a long code rather than truncating it', () => {
    const LONG_CODE = 'ACCT-REGIONAL-SUBSIDIARY-CONSOLIDATION-' + '9'.repeat(40);
    renderWithProviders(
      <ChartTable accounts={[{ ...ACCOUNTS[0], code: LONG_CODE } as GlAccount]} />,
    );
    const link = screen.getByRole('link', { name: LONG_CODE });
    expect(link).toHaveStyle({ overflowWrap: 'anywhere' });
    expect(link).not.toHaveClass('MuiTypography-noWrap');
    expect(link).not.toHaveAttribute('title');
  });

  it('puts the table in a keyboard-scrollable region, so a 375 px page never overflows', () => {
    renderWithProviders(<ChartTable accounts={ACCOUNTS} />);
    const region = screen.getByRole('region', { name: 'Chart of accounts table' });
    expect(region).toHaveAttribute('tabindex', '0');
  });
});
