import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { JournalLineage, PostedJournal } from '../posted-contract';
import { JournalLineageCard } from './journal-lineage-card';

const JOURNAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b10';
const ORIGINAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b11';
const REVERSAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b12';
const MANUAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b13';
const RULE_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b14';
const CORRECTS_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b15';
const CORRECTED_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b16';

function journal(overrides: Partial<PostedJournal>): PostedJournal {
  return {
    id: JOURNAL_ID,
    entryNumber: '1004',
    entryType: 'STANDARD',
    branchId: null,
    fiscalPeriodId: MANUAL_ID,
    postingDate: '07-09-2026',
    businessDate: '07-09-2026',
    currencyCode: 'KES',
    functionalCurrencyCode: 'KES',
    totalFunctionalAmount: '10.00',
    lineCount: 2,
    narrative: null,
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

function lineage(overrides: {
  sourceModule?: string;
  sourceEntityType?: string;
  sourceEntityId?: string;
  eventCode?: string;
  sourceReference?: string;
  journal?: PostedJournal | null;
  reversedBy?: string | null;
  correctedBy?: string | null;
  corrects?: string | null;
  rule?: string | null;
}): JournalLineage {
  return {
    postingRequest: {
      id: '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b20',
      sourceModule: overrides.sourceModule ?? 'accounting',
      sourceEntityType: overrides.sourceEntityType ?? 'MANUAL_JOURNAL',
      sourceEntityId: overrides.sourceEntityId ?? MANUAL_ID,
      sourceReference: overrides.sourceReference ?? `manual-journal:${MANUAL_ID}`,
      eventCode: overrides.eventCode ?? 'MANUAL_JOURNAL',
      status: 'POSTED',
      postingRuleVersionId: overrides.rule ?? null,
      correctsPostingRequestId: overrides.corrects ?? null,
      postingDate: '07-09-2026',
      businessDate: '07-09-2026',
      postedAt: '2026-09-07T08:30:00Z',
    },
    journal: overrides.journal === undefined ? journal({}) : overrides.journal,
    reversedByJournalEntryId: overrides.reversedBy ?? null,
    correctedByPostingRequestId: overrides.correctedBy ?? null,
  };
}

describe('JournalLineageCard', () => {
  it('names a manual source with a link to the manual journal', () => {
    renderWithProviders(
      <JournalLineageCard
        lineage={lineage({})}
        links={{
          manualJournal: {
            href: `/accounting/manual-journals/${MANUAL_ID}`,
            label: 'Manual journal: Accrual for July',
          },
          numbers: new Map(),
        }}
      />,
    );

    expect(screen.getByRole('link', { name: 'Manual journal: Accrual for July' })).toHaveAttribute(
      'href',
      `/accounting/manual-journals/${MANUAL_ID}`,
    );
  });

  it.each([
    ['/accounting/opening-balances/b1', 1],
    [null, 0],
  ])('names an opening batch as its source, linked to %s', (openingBatchHref, links) => {
    renderWithProviders(
      <JournalLineageCard
        lineage={lineage({ sourceEntityType: 'OPENING_BALANCE_BATCH' })}
        links={{ manualJournal: null, openingBatchHref, numbers: new Map() }}
      />,
    );
    expect(screen.getByText('Opening balances')).toBeInTheDocument();
    expect(screen.queryAllByRole('link', { name: 'Opening balances' })).toHaveLength(links);
  });

  it.each([
    ['/accounting/appropriations/a1', 1],
    [null, 0],
  ])('names a surplus appropriation as its source, linked to %s', (appropriationHref, links) => {
    renderWithProviders(
      <JournalLineageCard
        lineage={lineage({ sourceEntityType: 'SURPLUS_APPROPRIATION' })}
        links={{ manualJournal: null, appropriationHref, numbers: new Map() }}
      />,
    );
    expect(screen.getByText('Surplus appropriation')).toBeInTheDocument();
    expect(screen.queryAllByRole('link', { name: 'Surplus appropriation' })).toHaveLength(links);
  });

  it('names a reversal source as Reversal of journal 1003', () => {
    renderWithProviders(
      <JournalLineageCard
        lineage={lineage({
          sourceEntityType: 'JOURNAL_REVERSAL',
          sourceEntityId: ORIGINAL_ID,
          sourceReference: `reversal:${ORIGINAL_ID}`,
          eventCode: 'JOURNAL_REVERSAL',
        })}
        links={{
          manualJournal: null,
          numbers: new Map([[ORIGINAL_ID, '1003']]),
        }}
      />,
    );

    expect(screen.getByRole('link', { name: 'Reversal of journal 1003' })).toHaveAttribute(
      'href',
      `/accounting/journals/${ORIGINAL_ID}`,
    );
  });

  it('shows Reverses, Reversed by and Corrected by only when set', () => {
    const { unmount } = renderWithProviders(
      <JournalLineageCard
        lineage={lineage({})}
        links={{ manualJournal: null, numbers: new Map() }}
      />,
    );
    expect(screen.queryByText('Reverses')).not.toBeInTheDocument();
    expect(screen.queryByText('Reversed by')).not.toBeInTheDocument();
    expect(screen.queryByText('Corrected by posting request')).not.toBeInTheDocument();
    expect(screen.queryByText('Corrects posting request')).not.toBeInTheDocument();
    expect(screen.queryByText('Posting rule version')).not.toBeInTheDocument();
    unmount();

    renderWithProviders(
      <JournalLineageCard
        lineage={lineage({
          journal: journal({ reversesJournalEntryId: ORIGINAL_ID }),
          reversedBy: REVERSAL_ID,
          correctedBy: CORRECTED_ID,
          corrects: CORRECTS_ID,
          rule: RULE_ID,
        })}
        links={{
          manualJournal: null,
          numbers: new Map([
            [ORIGINAL_ID, '1001'],
            [REVERSAL_ID, '1005'],
          ]),
        }}
      />,
    );
    expect(screen.getByRole('link', { name: 'Journal 1001' })).toHaveAttribute(
      'href',
      `/accounting/journals/${ORIGINAL_ID}`,
    );
    expect(screen.getByRole('link', { name: 'Journal 1005' })).toHaveAttribute(
      'href',
      `/accounting/journals/${REVERSAL_ID}`,
    );
    expect(screen.getByText('Corrected by posting request')).toBeInTheDocument();
    expect(
      screen.getByText('A replacement posting was made after the reversal.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy posting rule version' })).toBeInTheDocument();
  });

  it("warns when the lineage can't be read", () => {
    renderWithProviders(
      <JournalLineageCard lineage={null} links={{ manualJournal: null, numbers: new Map() }} />,
    );

    expect(screen.getByText("The lineage can't be read right now.")).toBeInTheDocument();
  });
});
