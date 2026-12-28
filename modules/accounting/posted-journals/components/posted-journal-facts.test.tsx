import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { PostedJournal } from '../posted-contract';
import { PostedJournalFacts } from './posted-journal-facts';

const JOURNAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b01';
const PERIOD_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b02';
const FISCAL_HREF = `/accounting/fiscal/periods/${PERIOD_ID}`;

function journal(overrides: Partial<PostedJournal>): PostedJournal {
  return {
    id: JOURNAL_ID,
    entryNumber: '1001',
    entryType: 'MANUAL',
    branchId: null,
    fiscalPeriodId: PERIOD_ID,
    postingDate: '07-09-2026',
    businessDate: '07-09-2026',
    currencyCode: 'KES',
    functionalCurrencyCode: 'KES',
    totalFunctionalAmount: '98765432109876543.21',
    lineCount: 2,
    narrative: 'Rent for September',
    reversesJournalEntryId: null,
    reversedByJournalEntryId: null,
    postingJournals: [],
    reversedOnlyBy: null,
    postedAt: '2026-09-07T08:30:00Z',
    postedBy: null,
    preparedBy: null,
    submittedBy: null,
    lines: [],
    ...overrides,
  };
}

describe('PostedJournalFacts', () => {
  it('links the fiscal period only with fiscal_period.view tenant-wide', () => {
    const { unmount } = renderWithProviders(
      <PostedJournalFacts
        callerId="u1"
        journal={journal({})}
        branchLabel="All branches"
        timeZone="Africa/Nairobi"
        fiscalPeriodHref={FISCAL_HREF}
      />,
    );
    expect(screen.getByRole('link', { name: 'View fiscal period' })).toHaveAttribute(
      'href',
      FISCAL_HREF,
    );
    unmount();

    renderWithProviders(
      <PostedJournalFacts
        callerId="u1"
        journal={journal({})}
        branchLabel="All branches"
        timeZone="Africa/Nairobi"
        fiscalPeriodHref={null}
      />,
    );
    expect(screen.queryByRole('link', { name: 'View fiscal period' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy fiscal period' })).toBeInTheDocument();
  });

  it("shows posted at in the organisation's zone", () => {
    renderWithProviders(
      <PostedJournalFacts
        callerId="u1"
        journal={journal({ postedAt: '2026-09-07T08:30:00Z' })}
        branchLabel="All branches"
        timeZone="Africa/Nairobi"
        fiscalPeriodHref={null}
      />,
    );

    // 08:30 UTC is 11:30 in Nairobi (UTC+3).
    expect(screen.getByText('Posted at')).toBeInTheDocument();
    expect(screen.getByText('7 Sep 2026, 11:30')).toBeInTheDocument();
  });

  it('shows the total exactly and the functional currency beside it', () => {
    const { container } = renderWithProviders(
      <PostedJournalFacts
        callerId="u1"
        journal={journal({})}
        branchLabel="All branches"
        timeZone="UTC"
        fiscalPeriodHref={null}
      />,
    );
    const list = container.querySelector('dl') as HTMLElement;

    expect(list).toHaveTextContent('KES 98,765,432,109,876,543.21');
    expect(list).toHaveTextContent('Rent for September');
  });
});
