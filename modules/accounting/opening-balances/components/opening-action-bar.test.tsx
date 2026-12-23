import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { BATCH_ID } from '../opening-fixtures';
import type { OpeningActionView } from '../opening-rules';
import { OpeningActionBar } from './opening-action-bar';

const { amendOpeningBatchAction, openingTransitionAction } = vi.hoisted(() => ({
  amendOpeningBatchAction: vi.fn(),
  openingTransitionAction:
    vi.fn<
      (id: string, action: string, previous: unknown, formData: FormData) => Promise<unknown>
    >(),
}));
vi.mock('../opening-actions', () => ({ amendOpeningBatchAction, openingTransitionAction }));

const show = (actions: OpeningActionView[]) => {
  renderWithProviders(
    <OpeningActionBar
      batchId={BATCH_ID}
      rowVersion={7}
      actions={actions}
      details={{ openingDate: '2026-08-31', description: 'Old' }}
    />,
  );
};
const allow = (action: OpeningActionView['action']) => ({ action, allowed: true });

describe('OpeningActionBar', () => {
  beforeEach(() => {
    openingTransitionAction.mockReset();
    openingTransitionAction.mockResolvedValue({ ok: true });
  });

  it('shows an action that cannot be taken with its reason', () => {
    show([{ action: 'approve', allowed: false, reason: 'Someone else must decide.' }]);
    expect(screen.getByRole('button', { name: 'Approve and post' })).toBeDisabled();
    expect(screen.getByText('Someone else must decide.')).toBeInTheDocument();
  });

  it('says what submit checks before it is sent', async () => {
    const user = userEvent.setup();
    show([allow('submit')]);
    await user.click(screen.getByRole('button', { name: 'Submit for approval' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(5);
    expect(dialog).toHaveTextContent('No line is on a control account.');
  });

  it('warns that approving posts, and sends the version the page showed', async () => {
    const user = userEvent.setup();
    show([allow('approve')]);
    await user.click(screen.getByRole('button', { name: 'Approve and post' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('The only way to undo it is to reverse the whole batch');
    await user.click(within(dialog).getByRole('button', { name: 'Approve and post' }));
    await waitFor(() => {
      expect(openingTransitionAction).toHaveBeenCalled();
    });
    const [id, action, , formData] = openingTransitionAction.mock.calls[0] ?? [];
    expect([id, action, formData?.get('rowVersion')]).toEqual([BATCH_ID, 'approve', '7']);
  });

  it('links to the editor and the import', () => {
    show([allow('editLines'), allow('importLines')]);
    expect(screen.getByRole('link', { name: 'Import CSV' })).toHaveAttribute(
      'href',
      `/accounting/opening-balances/${BATCH_ID}/import`,
    );
    expect(screen.getByRole('link', { name: 'Edit lines' })).toHaveAttribute(
      'href',
      `/accounting/opening-balances/${BATCH_ID}/lines`,
    );
  });
});
