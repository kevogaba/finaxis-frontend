import { describe, expect, it } from 'vitest';
import { screen, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { PostedJournalSummary } from '../posted-contract';
import { PostedJournalsTable } from './posted-journals-table';

const BRANCH_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b6a';
const JOURNAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b99';

function journal(overrides: Partial<PostedJournalSummary> = {}): PostedJournalSummary {
  return {
    id: JOURNAL_ID,
    entryNumber: '1001',
    entryType: 'MANUAL',
    branchId: BRANCH_ID,
    fiscalPeriodId: '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b77',
    postingDate: '07-09-2026',
    businessDate: '07-09-2026',
    currencyCode: 'KES',
    functionalCurrencyCode: 'KES',
    totalFunctionalAmount: '1500.00',
    lineCount: 2,
    narrative: 'Accrual for July',
    reversesJournalEntryId: null,
    postedAt: '2026-09-07T10:28:00Z',
    postedBy: null,
    preparedBy: null,
    submittedBy: null,
    ...overrides,
  };
}

describe('PostedJournalsTable', () => {
  it('links the entry number to /accounting/journals/{id}', () => {
    renderWithProviders(
      <PostedJournalsTable
        journals={[journal()]}
        branchNames={new Map([[BRANCH_ID, 'Head Office']])}
      />,
    );

    const table = screen.getByRole('table', { name: 'Posted journals' });
    expect(within(table).getByRole('link', { name: '1001' })).toHaveAttribute(
      'href',
      `/accounting/journals/${JOURNAL_ID}`,
    );
  });

  it('shows All branches for a branchless journal and the total at full precision', () => {
    renderWithProviders(
      <PostedJournalsTable
        journals={[
          journal({
            branchId: null,
            totalFunctionalAmount: '98765432109876543.21',
            narrative: null,
          }),
        ]}
        branchNames={new Map()}
      />,
    );

    const table = screen.getByRole('table', { name: 'Posted journals' });
    expect(within(table).getByText('All branches')).toBeInTheDocument();
    expect(within(table).getByText('KES 98,765,432,109,876,543.21')).toBeInTheDocument();
    expect(within(table).getByText('—')).toBeInTheDocument();
  });

  it('shows Reversal for a REVERSAL row and Unknown (X) for an unknown type', () => {
    renderWithProviders(
      <PostedJournalsTable
        journals={[
          journal({ id: JOURNAL_ID, entryType: 'REVERSAL', entryNumber: '1002' }),
          journal({
            id: '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b98',
            entryType: 'SETTLEMENT',
            entryNumber: '1003',
          }),
        ]}
        branchNames={new Map([[BRANCH_ID, 'Head Office']])}
      />,
    );

    const table = screen.getByRole('table', { name: 'Posted journals' });
    expect(within(table).getByText('Reversal')).toBeInTheDocument();
    expect(within(table).getByText('Unknown (SETTLEMENT)')).toBeInTheDocument();
  });
});
