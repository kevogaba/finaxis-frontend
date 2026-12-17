import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { ManualJournalSummary } from '../journal-contract';
import { ManualJournalsTable } from './manual-journals-table';

const DRAFT_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b6a';
const POSTED_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b6b';
const BRANCH_ID = '0196c8a3-0000-7000-8000-000000000001';

function journal(overrides: Partial<ManualJournalSummary>): ManualJournalSummary {
  return {
    id: DRAFT_ID,
    status: 'DRAFT',
    title: 'Accrual for July',
    narrative: '',
    externalReference: null,
    branchId: null,
    transactionDate: '07-09-2026',
    valueDate: null,
    postingDate: null,
    statusReason: null,
    journalEntryId: null,
    rowVersion: 1,
    ...overrides,
  };
}

describe('ManualJournalsTable', () => {
  it('links each title to /accounting/manual-journals/{id}', () => {
    renderWithProviders(
      <ManualJournalsTable
        journals={[
          journal({ id: DRAFT_ID, title: 'Accrual for July' }),
          journal({ id: POSTED_ID, title: 'Depreciation', status: 'POSTED' }),
        ]}
        branchNames={new Map()}
      />,
    );

    const table = screen.getByRole('table', { name: 'Manual journals' });
    expect(within(table).getByRole('link', { name: /Accrual for July/ })).toHaveAttribute(
      'href',
      `/accounting/manual-journals/${DRAFT_ID}`,
    );
    expect(within(table).getByRole('link', { name: /Depreciation/ })).toHaveAttribute(
      'href',
      `/accounting/manual-journals/${POSTED_ID}`,
    );
  });

  it('shows Not set for an undated draft and All branches for a null branch', () => {
    renderWithProviders(<ManualJournalsTable journals={[journal({})]} branchNames={new Map()} />);

    const table = screen.getByRole('table', { name: 'Manual journals' });
    expect(within(table).getByText('Not set')).toBeInTheDocument();
    expect(within(table).getByText('All branches')).toBeInTheDocument();
    expect(within(table).getByText('Draft')).toBeInTheDocument();
  });

  it('names a branch from the map, and a short id for one it does not know', () => {
    renderWithProviders(
      <ManualJournalsTable
        journals={[
          journal({ id: DRAFT_ID, branchId: BRANCH_ID, postingDate: '31-07-2026' }),
          journal({
            id: POSTED_ID,
            title: 'Other',
            branchId: '0196c8a4-0000-7000-8000-000000000002',
            externalReference: 'JV-9',
          }),
        ]}
        branchNames={new Map([[BRANCH_ID, 'Westlands']])}
      />,
    );

    const table = screen.getByRole('table', { name: 'Manual journals' });
    expect(within(table).getByText('Westlands')).toBeInTheDocument();
    expect(within(table).getByText('Branch 0196c8a4')).toBeInTheDocument();
    expect(within(table).getByText('JV-9')).toBeInTheDocument();
  });

  it('shows a hint under the branch name when one is given', () => {
    renderWithProviders(
      <ManualJournalsTable
        journals={[journal({ branchId: BRANCH_ID })]}
        branchNames={new Map([[BRANCH_ID, 'Westlands']])}
        hints={new Map([[DRAFT_ID, 'Approve it from this branch']])}
      />,
    );

    expect(screen.getByText('Approve it from this branch')).toBeInTheDocument();
  });
});
