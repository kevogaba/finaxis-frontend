import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { AuthorityLimit } from '../authority-limit-contract';
import {
  AuthorityLimitDirectoryTable,
  type AuthorityLimitRow,
} from './authority-limit-directory-table';

const LIMIT: AuthorityLimit = {
  id: '0195f2a0-1111-7000-8000-000000000001',
  subjectType: 'ROLE',
  roleId: '0195f2a0-2222-7000-8000-000000000002',
  userId: null,
  operationClass: 'JOURNAL_APPROVE',
  currencyCode: 'KES',
  maxAmount: '250000.000000',
  effectiveFrom: '01-01-2026',
  effectiveTo: null,
  status: 'APPROVED',
  proposedBy: '0195f2a0-3333-7000-8000-000000000003',
  proposedAt: '2026-07-02T09:00:00Z',
  decidedBy: null,
  decidedAt: null,
  decisionReason: null,
  rowVersion: 2,
};

const ROWS: readonly AuthorityLimitRow[] = [
  { limit: LIMIT, subject: 'Tenant admin', proposer: 'Backend Jane Manager' },
  {
    limit: {
      ...LIMIT,
      id: '0195f2a0-1111-7000-8000-000000000009',
      subjectType: 'USER',
      roleId: null,
      userId: '0195f2a0-5555-7000-8000-000000000005',
      operationClass: 'JOURNAL_REVERSE',
      maxAmount: '50000.500000',
      effectiveTo: '30-06-2027',
      status: 'PENDING',
    },
    subject: '0195f2a0-5555-7000-8000-000000000005',
    proposer: '0195f2a0-3333-7000-8000-000000000003',
  },
];

describe('authority limit directory table', () => {
  it('sits in a keyboard-scrollable region named for the table, with a labelled table', () => {
    renderWithProviders(<AuthorityLimitDirectoryTable rows={ROWS} />);

    const region = screen.getByRole('region', { name: 'Authority limits table' });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(within(region).getByRole('table', { name: 'Authority limits' })).toBeInTheDocument();
  });

  it('names the columns a reviewer reads: subject, act, limit, window, status and proposer', () => {
    renderWithProviders(<AuthorityLimitDirectoryTable rows={ROWS} />);

    const table = screen.getByRole('table', { name: 'Authority limits' });
    for (const heading of ['Subject', 'Act', 'Limit', 'From', 'To', 'Status', 'Proposed by']) {
      expect(within(table).getByRole('columnheader', { name: heading })).toBeInTheDocument();
    }
  });

  it('links each subject to its record and shows the amount, act, window and status as words', () => {
    renderWithProviders(<AuthorityLimitDirectoryTable rows={ROWS} />);

    const table = screen.getByRole('table', { name: 'Authority limits' });
    const first = within(table).getByRole('row', { name: /Tenant admin/ });
    expect(within(first).getByRole('link', { name: 'Tenant admin' })).toHaveAttribute(
      'href',
      `/admin/authority-limits/${LIMIT.id}`,
    );
    expect(first).toHaveTextContent('Approve journals');
    expect(first).toHaveTextContent('250,000.00');
    expect(first).toHaveTextContent('Open');
    expect(first).toHaveTextContent('Approved');
    expect(first).toHaveTextContent('Backend Jane Manager');

    const second = within(table).getByRole('row', { name: /Reverse journals/ });
    expect(second).toHaveTextContent('50,000.50');
    expect(second).toHaveTextContent('30 Jun 2027');
    expect(second).toHaveTextContent('Pending approval');
  });
});
