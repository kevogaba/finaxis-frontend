import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import { JournalRevisions, type RevisionView } from './journal-revisions';

function revision(number: number, amendedBy: string): RevisionView {
  return {
    key: `rev-${number}`,
    number,
    amendedAt: '08-09-2026 10:15',
    amendedBy,
    header: <div>Header of revision {number}</div>,
    lines: <div>Lines of revision {number}</div>,
  };
}

describe('JournalRevisions', () => {
  it('says when and by whom each was made', () => {
    renderWithProviders(
      <JournalRevisions revisions={[revision(1, 'You'), revision(2, 'Brian Mwangi')]} />,
    );

    expect(screen.getByText('Revision 1 · 08-09-2026 10:15 · You')).toBeInTheDocument();
    expect(screen.getByText('Revision 2 · 08-09-2026 10:15 · Brian Mwangi')).toBeInTheDocument();
  });

  it('renders each revision header and lines inside its accordion', async () => {
    const user = userEvent.setup();
    renderWithProviders(<JournalRevisions revisions={[revision(1, 'You')]} />);

    await user.click(screen.getByRole('button', { name: /Revision 1/ }));

    expect(screen.getByText('Header of revision 1')).toBeVisible();
    expect(screen.getByText('Lines of revision 1')).toBeVisible();
  });
});
