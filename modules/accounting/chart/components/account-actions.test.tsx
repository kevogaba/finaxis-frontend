import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { AccountActions, type AccountActionView } from './account-actions';

const { transitionAccountAction } = vi.hoisted(() => ({
  transitionAccountAction: vi.fn(),
}));
vi.mock('../chart-actions', () => ({
  transitionAccountAction: (...args: unknown[]) => transitionAccountAction(...args) as unknown,
}));

const ACCOUNT_ID = '11111111-1111-4111-8111-111111111111';
// The named result transitionAccountAction returns for the platform's self-approval 403
// (chart-actions.test.ts pins the mapping); the dialog must keep open with it.
const SELF_APPROVAL = {
  ok: false,
  formError: "You can't approve an account you submitted.",
  fieldErrors: {},
  code: 'accounting.gl_account_self_approval',
  requestId: 'req-4',
};
const NETWORK = {
  ok: false,
  formError: 'Something went wrong. Try again in a moment.',
  fieldErrors: {},
  code: null,
  requestId: null,
};

function renderActions(actions: AccountActionView[]) {
  renderWithProviders(
    <AccountActions
      accountId={ACCOUNT_ID}
      code="1000.CASH"
      actions={actions}
      contextOrganisationId="org-1"
    />,
  );
}

const PENDING: AccountActionView[] = [
  { action: 'approve', allowed: true },
  { action: 'reject', allowed: true },
  { action: 'deactivate', allowed: false, reason: 'Only an active account can be deactivated.' },
  { action: 'edit', allowed: false, reason: 'This account is not a draft.' },
];

describe('AccountActions', () => {
  beforeEach(() => {
    transitionAccountAction.mockReset();
  });

  it('shows a blocked action disabled with its reason', () => {
    renderActions([
      { action: 'approve', allowed: false, reason: 'This account is not awaiting approval.' },
    ]);

    const approve = screen.getByRole('button', { name: 'Approve' });
    expect(approve).toBeDisabled();
    expect(approve).toHaveAccessibleDescription('This account is not awaiting approval.');
  });

  it('offers an enabled approve and names the account in its dialog', async () => {
    const user = userEvent.setup();
    renderActions(PENDING);

    expect(screen.getByRole('button', { name: 'Approve' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Deactivate' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Approve' }));

    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Approve 1000.CASH?')).toBeInTheDocument();
  });

  it('shows the named non-destructive message for a self-approval and keeps the dialog open', async () => {
    const user = userEvent.setup();
    transitionAccountAction.mockResolvedValueOnce(SELF_APPROVAL);
    renderActions(PENDING);

    await user.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "You can't approve an account you submitted.",
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(transitionAccountAction.mock.calls[0]?.[0]).toBe(ACCOUNT_ID);
    expect(transitionAccountAction.mock.calls[0]?.[1]).toBe('approve');
  });

  // The platform takes an optional reason on submit and approve (contract B.1), so the dialog offers it.
  it('sends an optional reason with an approve, when one is typed', async () => {
    const user = userEvent.setup();
    transitionAccountAction.mockResolvedValueOnce({ ok: true });
    renderActions(PENDING);

    await user.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(
      within(dialog).getByRole('textbox', { name: 'Reason (optional)' }),
      'Checked against the policy',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));

    await waitFor(() => {
      expect(transitionAccountAction).toHaveBeenCalledTimes(1);
    });
    expect(transitionAccountAction.mock.calls[0]?.[1]).toBe('approve');
    const formData = transitionAccountAction.mock.calls[0]?.[3] as FormData;
    expect(formData.get('reason')).toBe('Checked against the policy');
  });

  it('sends a submit with no reason when none is typed', async () => {
    const user = userEvent.setup();
    transitionAccountAction.mockResolvedValueOnce({ ok: true });
    renderActions([{ action: 'submit', allowed: true }]);

    await user.click(screen.getByRole('button', { name: 'Submit for approval' }));
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: 'Submit for approval' }));

    await waitFor(() => {
      expect(transitionAccountAction).toHaveBeenCalledTimes(1);
    });
    expect(transitionAccountAction.mock.calls[0]?.[1]).toBe('submit');
    const formData = transitionAccountAction.mock.calls[0]?.[3] as FormData;
    expect(formData.get('reason')).toBe('');
  });

  it('retries a failed reject with the typed reason and the same idempotency key', async () => {
    const user = userEvent.setup();
    transitionAccountAction.mockResolvedValueOnce(NETWORK).mockResolvedValueOnce({ ok: true });
    renderActions(PENDING);

    await user.click(screen.getByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByRole('textbox', { name: 'Reason' }), 'Wrong parent');
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => {
      expect(transitionAccountAction).toHaveBeenCalledTimes(1);
    });
    // The button stays disabled until the failure is back.
    await within(dialog).findByRole('alert');
    await user.click(within(dialog).getByRole('button', { name: 'Reject' }));
    await waitFor(() => {
      expect(transitionAccountAction).toHaveBeenCalledTimes(2);
    });

    const [first, second] = transitionAccountAction.mock.calls.map((call) => call[3] as FormData);
    expect(first?.get('reason')).toBe('Wrong parent');
    expect(second?.get('reason')).toBe('Wrong parent');
    expect(second?.get('idempotencyKey')).toBe(first?.get('idempotencyKey'));
  });
});
