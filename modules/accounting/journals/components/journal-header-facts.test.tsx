import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { ManualJournal } from '../journal-contract';
import { JournalHeaderFacts } from './journal-header-facts';

const JOURNAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b6a';
const ENTRY_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b77';

function journal(overrides: Partial<ManualJournal>): ManualJournal {
  return {
    id: JOURNAL_ID,
    status: 'DRAFT',
    title: 'Accrual for July',
    narrative: 'Month-end accrual',
    externalReference: null,
    branchId: null,
    transactionDate: '31-07-2026',
    valueDate: null,
    postingDate: null,
    statusReason: null,
    journalEntryId: null,
    rowVersion: 1,
    createdBy: null,
    submittedBy: null,
    approvedBy: null,
    functionalCurrencyCode: 'KES',
    lines: [],
    ...overrides,
  };
}

describe('JournalHeaderFacts', () => {
  it('says an undated draft is dated when approved, and shows the branch label', () => {
    const { container } = renderWithProviders(
      <JournalHeaderFacts callerId="u1" journal={journal({})} branchLabel="All branches" />,
    );

    const list = container.querySelector('dl') as HTMLElement;
    expect(within(list).getAllByText('Not set — the business date when approved')).toHaveLength(2);
    expect(within(list).getByText('All branches')).toBeInTheDocument();
    expect(within(list).getByText('Month-end accrual')).toBeInTheDocument();
  });

  it('shows the posted entry only for a posted journal', () => {
    const { unmount } = renderWithProviders(
      <JournalHeaderFacts
        callerId="u1"
        journal={journal({ status: 'POSTED', journalEntryId: ENTRY_ID, postingDate: '31-07-2026' })}
        branchLabel="All branches"
      />,
    );
    expect(screen.getByText('Posted journal')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy posted journal' })).toBeInTheDocument();
    unmount();

    renderWithProviders(
      <JournalHeaderFacts callerId="u1" journal={journal({})} branchLabel="All branches" />,
    );
    expect(screen.queryByText('Posted journal')).not.toBeInTheDocument();
  });

  it('a posted manual journal links to /accounting/journals/{journalEntryId}', () => {
    renderWithProviders(
      <JournalHeaderFacts
        callerId="u1"
        journal={journal({ status: 'POSTED', journalEntryId: ENTRY_ID, postingDate: '31-07-2026' })}
        branchLabel="All branches"
      />,
    );

    expect(screen.getByRole('link', { name: 'Open the posted journal' })).toHaveAttribute(
      'href',
      `/accounting/journals/${ENTRY_ID}`,
    );
    expect(screen.getByRole('button', { name: 'Copy posted journal' })).toBeInTheDocument();
  });
});
