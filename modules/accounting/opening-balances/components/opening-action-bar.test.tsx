import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { BATCH_ID } from '../opening-fixtures';
import type { OpeningAction } from '../opening-rules';
import { OpeningActionBar } from './opening-action-bar';

const { amendOpeningBatchAction, openingTransitionAction } = vi.hoisted(() => ({
  amendOpeningBatchAction: vi.fn(),
  openingTransitionAction:
    vi.fn<
      (id: string, action: string, previous: unknown, formData: FormData) => Promise<unknown>
    >(),
}));
vi.mock('../opening-actions', () => ({ amendOpeningBatchAction, openingTransitionAction }));

const show = (actions: OpeningAction[]) => {
  renderWithProviders(
    <OpeningActionBar
      batchId={BATCH_ID}
      rowVersion={7}
      actions={actions}
      details={{ openingDate: '2026-08-31', description: 'Old' }}
    />,
  );
};

describe('OpeningActionBar', () => {
  beforeEach(() => {
    openingTransitionAction.mockReset();
    openingTransitionAction.mockResolvedValue({ ok: true });
  });

  it('orders a draft: Submit filled, Edit lines outlined, the rest in the menu with Cancel last', async () => {
    const user = userEvent.setup();
    show(['editLines', 'importLines', 'editDetails', 'submit', 'cancel']);
    expect(screen.getByRole('button', { name: 'Submit for approval' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Edit lines' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'More actions for opening balances' }));
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Import lines',
      'Edit details',
      'Cancel draft',
    ]);
  });

  it('takes back what waits, naming the version the page showed', async () => {
    const user = userEvent.setup();
    show(['withdraw']);
    await user.click(screen.getByRole('button', { name: 'Withdraw' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('They become a draft again');
    await user.click(within(dialog).getByRole('button', { name: 'Withdraw' }));
    await waitFor(() => {
      expect(openingTransitionAction).toHaveBeenCalled();
    });
    const [id, action, , formData] = openingTransitionAction.mock.calls[0] ?? [];
    expect([id, action, formData?.get('rowVersion')]).toEqual([BATCH_ID, 'withdraw', '7']);
  });

  it('warns that approving posts, and sends the version the page showed', async () => {
    const user = userEvent.setup();
    show(['approve']);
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

  it('links to the editor and the import', async () => {
    const user = userEvent.setup();
    show(['editLines', 'importLines']);
    await user.click(screen.getByRole('button', { name: 'More actions for opening balances' }));
    expect(screen.getByRole('menuitem', { name: 'Import lines' })).toHaveAttribute(
      'href',
      `/accounting/opening-balances/${BATCH_ID}/import`,
    );
    expect(screen.getByRole('link', { name: 'Edit lines', hidden: true })).toHaveAttribute(
      'href',
      `/accounting/opening-balances/${BATCH_ID}/lines`,
    );
  });
});
