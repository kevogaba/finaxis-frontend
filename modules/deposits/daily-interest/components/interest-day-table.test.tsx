import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { InterestDay } from '../daily-interest-contract';
import { InterestDayTable } from './interest-day-table';

const day = (branchId: string): InterestDay => ({
  ...{ id: branchId, on: '01-09-2026', branchId, status: 'POSTED', accounts: 3 },
  ...{ posted: '120.00', notTakenBack: '0.00', currencyCode: 'KES', journalId: `j-${branchId}` },
});
const show = (opens: readonly string[]) =>
  renderWithProviders(
    <InterestDayTable
      days={[day('here'), day('there')]}
      branchLabel={(id) => id}
      opensJournalsAt={(id) => opens.includes(id)}
    />,
  );

describe('InterestDayTable', () => {
  it('links the journals of the branches the reader may open, and only those', () => {
    show(['here']);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: /here$/ })).toHaveAttribute(
      'href',
      '/accounting/journals/j-here',
    );
  });

  it('leaves the column out for a reader of no journal', () => {
    show([]);
    expect(screen.queryByRole('columnheader', { name: 'In the books' })).toBeNull();
  });
});
