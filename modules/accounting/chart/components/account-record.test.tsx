import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { GlAccount } from '../chart-contract';
import { AccountRecord } from './account-record';

const ACCOUNT: GlAccount = {
  id: '22222222-2222-4222-8222-222222222222',
  code: '1000.CASH_ON_HAND',
  name: 'Cash on hand',
  accountClass: 'ASSET',
  usage: 'POSTABLE',
  status: 'PENDING_APPROVAL',
  normalBalance: 'DEBIT',
  parentAccountId: '33333333-3333-4333-8333-333333333333',
  description: null,
  isContraAccount: false,
  manualPostingAllowed: true,
  isControlAccount: false,
  controlSubledgerKind: null,
  currencyCode: 'KES',
  designation: null,
  balanceWatch: null,
  isMonetary: true,
  statusReason: 'Sent back for a clearer name.',
  rowVersion: 2,
  createdBy: null,
  submittedBy: null,
  approvedBy: null,
};

const PARENT: GlAccount = {
  ...ACCOUNT,
  id: '33333333-3333-4333-8333-333333333333',
  code: '1000',
  name: 'Assets',
  usage: 'HEADER',
  parentAccountId: null,
};

describe('AccountRecord', () => {
  it('shows the details, the status reason and the ancestry as links', () => {
    renderWithProviders(
      <AccountRecord callerId="u1" account={ACCOUNT} ancestry={{ ok: true, value: [PARENT] }} />,
    );

    expect(screen.getByText('Asset')).toBeInTheDocument();
    expect(screen.getByText('Postable')).toBeInTheDocument();
    expect(screen.getByText('Debit')).toBeInTheDocument();
    expect(screen.getByText('KES')).toBeInTheDocument();
    expect(screen.getByText('Sent back for a clearer name.')).toBeInTheDocument();

    const hierarchy = screen.getByRole('navigation', { name: 'Account hierarchy' });
    expect(within(hierarchy).getByRole('link', { name: '1000 Assets' })).toHaveAttribute(
      'href',
      `/accounting/accounts/${PARENT.id}`,
    );
    expect(within(hierarchy).getByText('1000.CASH_ON_HAND Cash on hand')).toBeInTheDocument();
  });

  it('names an unknown enum value rather than failing', () => {
    renderWithProviders(
      <AccountRecord
        callerId="u1"
        account={{ ...ACCOUNT, status: 'FROZEN', accountClass: 'NEW_CLASS', statusReason: null }}
        ancestry={{ ok: true, value: [] }}
      />,
    );

    expect(screen.getByText('Unknown (NEW_CLASS)')).toBeInTheDocument();
    expect(screen.getByText('Unknown (FROZEN)')).toBeInTheDocument();
    expect(screen.getByText('This is a top-level account.')).toBeInTheDocument();
  });
});
