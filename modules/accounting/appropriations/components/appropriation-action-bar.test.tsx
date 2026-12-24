import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { APPROPRIATION_ID } from '../appropriation-fixtures';
import type { AppropriationAction } from '../appropriation-rules';
import { AppropriationActionBar } from './appropriation-action-bar';

const { transition } = vi.hoisted(() => ({
  transition:
    vi.fn<
      (id: string, action: string, previous: unknown, formData: FormData) => Promise<unknown>
    >(),
}));
vi.mock('../appropriation-actions', () => ({ appropriationTransitionAction: transition }));

const show = (actions: AppropriationAction[], dateField = false) => {
  renderWithProviders(
    <AppropriationActionBar
      appropriationId={APPROPRIATION_ID}
      rowVersion={7}
      actions={actions}
      reversalDate={{
        field: dateField,
        min: '2026-03-31',
        max: '2026-09-07',
        businessDate: '2026-09-07',
      }}
    />,
  );
};

describe('AppropriationActionBar', () => {
  beforeEach(() => {
    transition.mockReset();
    transition.mockResolvedValue({ ok: true });
  });

  it('links to the edit form', () => {
    show(['submit', 'edit', 'cancel']);
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      `/accounting/appropriations/${APPROPRIATION_ID}/edit`,
    );
  });

  it('says what submitting checks', async () => {
    const user = userEvent.setup();
    show(['submit', 'cancel']);
    await user.click(screen.getByRole('button', { name: 'Submit for approval' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(4);
    expect(dialog).toHaveTextContent('the minimum your regulator sets');
  });

  it('warns that approving posts, and sends the version the page showed', async () => {
    const user = userEvent.setup();
    show(['approve', 'reject']);
    await user.click(screen.getByRole('button', { name: 'Approve and post' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('posts the journal straight away');
    await user.click(within(dialog).getByRole('button', { name: 'Approve and post' }));
    await waitFor(() => {
      expect(transition).toHaveBeenCalled();
    });
    const [id, action, , formData] = transition.mock.calls[0] ?? [];
    expect([id, action, formData?.get('rowVersion')]).toEqual([APPROPRIATION_ID, 'approve', '7']);
  });

  it('offers a reversal date only to someone who may post to an earlier period', async () => {
    const user = userEvent.setup();
    show(['reverse'], true);
    await user.click(screen.getByRole('button', { name: 'Reverse appropriation' }));
    expect(screen.getByLabelText('Posting date')).toHaveAttribute('min', '2026-03-31');
  });

  it('otherwise names the business date the reversal takes', async () => {
    const user = userEvent.setup();
    show(['reverse']);
    await user.click(screen.getByRole('button', { name: 'Reverse appropriation' }));
    expect(screen.queryByLabelText('Posting date')).not.toBeInTheDocument();
    expect(screen.getByRole('alertdialog')).toHaveTextContent('business date (7 Sep 2026)');
  });
});
