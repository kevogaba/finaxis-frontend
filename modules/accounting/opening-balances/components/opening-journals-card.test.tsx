import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { BRANCH } from '../opening-fixtures';
import { OpeningJournalsCard } from './opening-journals-card';

const show = (reversed: boolean) =>
  renderWithProviders(
    <OpeningJournalsCard
      openingDate="31-08-2026"
      journals={[
        { id: 'j1', entryNumber: '1031', branchId: null },
        { id: 'j2', entryNumber: '1032', branchId: BRANCH },
      ]}
      reversed={reversed}
      branchNames={new Map([[BRANCH, 'Westlands']])}
    />,
  );

describe('OpeningJournalsCard', () => {
  it("links each journal with its branch, and the day's journals", () => {
    show(false);
    expect(screen.getByRole('link', { name: 'Journal 1031' })).toHaveAttribute(
      'href',
      '/accounting/journals/j1',
    );
    expect(screen.getByText(/· Westlands/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^All journals dated/ })).toHaveAttribute(
      'href',
      '/accounting/journals?from=2026-08-31&to=2026-08-31',
    );
    expect(screen.queryByText(/reversed it/)).not.toBeInTheDocument();
  });

  it('says where the reversals are, once it is reversed', () => {
    show(true);
    expect(screen.getByText('Open a journal to see the one that reversed it.')).toBeInTheDocument();
  });
});
