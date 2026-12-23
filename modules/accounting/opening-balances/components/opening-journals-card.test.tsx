import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { OpeningJournals } from '../opening-journals';
import { BRANCH } from '../opening-fixtures';
import { OpeningJournalsCard } from './opening-journals-card';

const journal = (id: string, entryNumber: string, branchId: string | null) =>
  ({ id, entryNumber, branchId }) as OpeningJournals['posted'][number];

function show(journals: OpeningJournals | null) {
  const { unmount } = renderWithProviders(
    <OpeningJournalsCard
      openingDate="31-08-2026"
      journals={journals}
      branchNames={new Map([[BRANCH, 'Westlands']])}
    />,
  );
  // Whatever was found, the reader can always look for themselves.
  expect(screen.getByRole('link', { name: /^All journals dated/ })).toHaveAttribute(
    'href',
    '/accounting/journals?from=2026-08-31&to=2026-08-31',
  );
  return unmount;
}

describe('OpeningJournalsCard', () => {
  it('links each journal with its branch', () => {
    show({
      posted: [journal('j1', '1031', null), journal('j2', '1032', BRANCH)],
      reversals: [journal('j3', '1033', null)],
      partial: true,
    });
    expect(screen.getByRole('link', { name: 'Journal 1031' })).toHaveAttribute(
      'href',
      '/accounting/journals/j1',
    );
    expect(screen.getByText(/· Westlands/)).toBeInTheDocument();
    expect(screen.getByRole('list', { name: 'Reversal journals' })).toBeInTheDocument();
    expect(screen.getByText(/some may be missing here/)).toBeInTheDocument();
  });

  it('says so when they could not be read, or were not found', () => {
    const unmount = show(null);
    expect(screen.getByText("The journals can't be read right now.")).toBeInTheDocument();
    unmount();
    show({ posted: [], reversals: [], partial: false });
    expect(screen.getByText("The journals couldn't be found from here.")).toBeInTheDocument();
  });
});
