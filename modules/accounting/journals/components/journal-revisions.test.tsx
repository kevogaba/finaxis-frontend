import { describe, expect, it } from 'vitest';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithProviders } from '@/test/test-utils';
import { JournalRevisions, type RevisionView } from './journal-revisions';

const CALLER = '0196c8a2-7d2f-7b1e-8a55-000000000001';
const OTHER = '0196c8a2-7d2f-7b1e-8a55-0000000000ff';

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
  it('names the caller as You and another member by short id', () => {
    renderWithProviders(
      <JournalRevisions
        callerUserId={CALLER}
        revisions={[revision(1, CALLER), revision(2, OTHER)]}
      />,
    );

    expect(screen.getByText('Revision 1 · 08-09-2026 10:15 · You')).toBeInTheDocument();
    expect(
      screen.getByText(`Revision 2 · 08-09-2026 10:15 · Another member (${OTHER.slice(0, 8)})`),
    ).toBeInTheDocument();
  });

  it('is case-insensitive about the caller id', () => {
    renderWithProviders(
      <JournalRevisions callerUserId={CALLER.toUpperCase()} revisions={[revision(1, CALLER)]} />,
    );

    expect(screen.getByText('Revision 1 · 08-09-2026 10:15 · You')).toBeInTheDocument();
  });

  it('renders each revision header and lines inside its accordion', async () => {
    const user = userEvent.setup();
    renderWithProviders(
      <JournalRevisions callerUserId={CALLER} revisions={[revision(1, OTHER)]} />,
    );

    await user.click(screen.getByRole('button', { name: /Revision 1/ }));

    expect(screen.getByText('Header of revision 1')).toBeVisible();
    expect(screen.getByText('Lines of revision 1')).toBeVisible();
  });
});
