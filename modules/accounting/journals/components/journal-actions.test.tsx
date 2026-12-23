import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { JournalActions, type JournalActionView } from './journal-actions';

const { journalTransitionAction } = vi.hoisted(() => ({
  journalTransitionAction: vi.fn(),
}));
vi.mock('../journal-actions', () => ({
  journalTransitionAction: (...args: unknown[]) => journalTransitionAction(...args) as unknown,
}));

const JOURNAL_ID = '0196c8a2-7d2f-7b1e-8a55-1f2e3d4c5b6a';
const NETWORK = {
  ok: false,
  formError: 'Something went wrong. Try again in a moment.',
  fieldErrors: {},
  code: null,
  requestId: null,
};
const APPROVE_BRANCH_SENTENCE =
  'This journal belongs to Westlands. Select Westlands to approve it.';

function renderActions(
  actions: JournalActionView[],
  edit: { allowed: boolean; reason?: string } | null = null,
) {
  renderWithProviders(
    <JournalActions
      journalId={JOURNAL_ID}
      title="Accrual for July"
      actions={actions}
      editHref={`/accounting/manual-journals/${JOURNAL_ID}/edit`}
      edit={edit}
      contextOrganisationId="org-1"
    />,
  );
}

describe('JournalActions', () => {
  beforeEach(() => {
    journalTransitionAction.mockReset();
  });

  it('renders a blocked Approve with its sentence and a Change branch link', () => {
    renderActions([
      {
        action: 'approve',
        allowed: false,
        reason: APPROVE_BRANCH_SENTENCE,
        changeBranch: true,
      },
    ]);

    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
    expect(screen.getByText(APPROVE_BRANCH_SENTENCE)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Change branch' })).toHaveAttribute(
      'href',
      '/select-context',
    );
  });

  it('shows Edit as a link when allowed and as a blocked button with its reason when not', () => {
    const { unmount } = renderWithProviders(
      <JournalActions
        journalId={JOURNAL_ID}
        title="Accrual for July"
        actions={[]}
        editHref={`/accounting/manual-journals/${JOURNAL_ID}/edit`}
        edit={{ allowed: true }}
        contextOrganisationId="org-1"
      />,
    );
    expect(screen.getByRole('link', { name: 'Edit' })).toHaveAttribute(
      'href',
      `/accounting/manual-journals/${JOURNAL_ID}/edit`,
    );
    unmount();

    renderActions([], {
      allowed: false,
      reason:
        'Only a draft can be edited. A journal waiting for approval returns to draft when it is rejected.',
    });
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled();
    expect(
      screen.getByText(
        'Only a draft can be edited. A journal waiting for approval returns to draft when it is rejected.',
      ),
    ).toBeInTheDocument();
  });

  it('Reject requires a reason and keeps it after a named failure', async () => {
    const user = userEvent.setup();
    journalTransitionAction.mockResolvedValueOnce(NETWORK).mockResolvedValueOnce({ ok: true });
    renderActions([{ action: 'reject', allowed: true }]);

    await user.click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    const reason = within(dialog).getByRole('textbox', { name: 'Reason' });
    await user.type(reason, 'Wrong branch');
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => {
      expect(journalTransitionAction).toHaveBeenCalledTimes(1);
    });

    expect(within(dialog).getByRole('textbox', { name: 'Reason' })).toHaveValue('Wrong branch');
  });

  it('reuses the dialog key on a retry, with the typed reason and the journal id', async () => {
    const user = userEvent.setup();
    journalTransitionAction.mockResolvedValueOnce(NETWORK).mockResolvedValueOnce({ ok: true });
    renderActions([{ action: 'reject', allowed: true }]);

    await user.click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox', { name: 'Reason' }), 'Wrong branch');
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => {
      expect(journalTransitionAction).toHaveBeenCalledTimes(1);
    });
    // The button stays disabled until the failure is back.
    await within(dialog).findByRole('alert');
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => {
      expect(journalTransitionAction).toHaveBeenCalledTimes(2);
    });

    const [first, second] = journalTransitionAction.mock.calls.map((call) => call[3] as FormData);
    expect(journalTransitionAction.mock.calls[0]?.slice(0, 2)).toEqual([JOURNAL_ID, 'reject']);
    expect(first?.get('reason')).toBe('Wrong branch');
    expect(second?.get('idempotencyKey')).toBe(first?.get('idempotencyKey'));
  });

  it("Cancel's reason is optional", async () => {
    const user = userEvent.setup();
    journalTransitionAction.mockResolvedValueOnce({ ok: true });
    renderActions([{ action: 'cancel', allowed: true }]);

    await user.click(screen.getByRole('button', { name: 'Cancel journal' }));
    // A destructive action's dialog is an alertdialog (ReasonDialog's tone="error").
    const dialog = await screen.findByRole('alertdialog');
    const reason = within(dialog).getByRole('textbox', { name: 'Reason (optional)' });
    expect(reason).not.toBeRequired();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel journal' }));

    await waitFor(() => {
      expect(journalTransitionAction).toHaveBeenCalledTimes(1);
    });
    expect(journalTransitionAction.mock.calls[0]?.[1]).toBe('cancel');
  });

  it('Submit and Approve confirm without a reason', async () => {
    const user = userEvent.setup();
    journalTransitionAction.mockResolvedValueOnce({ ok: true });
    renderActions([{ action: 'submit', allowed: true }]);

    await user.click(screen.getByRole('button', { name: 'Submit for approval' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Submit for approval' }));

    await waitFor(() => {
      expect(journalTransitionAction).toHaveBeenCalledTimes(1);
    });
    expect(journalTransitionAction.mock.calls[0]?.[1]).toBe('submit');
  });
});
