import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import { ACCOUNT_CHANGED, CONFIRM_USERNAME_MISMATCH, type AccountAction } from '../account-rules';
import { AccountLifecycleActions } from './account-lifecycle-actions';

const { deactivateAccount, reactivateAccount, suspendAccount } = vi.hoisted(() => ({
  deactivateAccount: vi.fn(),
  reactivateAccount: vi.fn(),
  suspendAccount: vi.fn(),
}));
vi.mock('../account-actions', () => ({
  deactivateAccount: (...args: unknown[]) => deactivateAccount(...args) as unknown,
  reactivateAccount: (...args: unknown[]) => reactivateAccount(...args) as unknown,
  suspendAccount: (...args: unknown[]) => suspendAccount(...args) as unknown,
}));

const USER = '17000000-0000-4000-8000-0000000000a7';
const ORG = '00000000-0000-0000-0000-000000000000';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NAME = 'Esi Mensah';
const USERNAME = 'esi.mensah';

/** The hero's slot: the record title is the page's `h1`, the focus fallback's target. */
const record = (actions: readonly AccountAction[]) => (
  <main>
    <h1>{NAME}</h1>
    <AccountLifecycleActions
      userId={USER}
      userName={NAME}
      username={USERNAME}
      actions={actions}
      contextOrganisationId={ORG}
    />
  </main>
);
const renderActions = (actions: readonly AccountAction[]) => renderWithProviders(record(actions));

/** Opens the header's menu and picks an item. */
async function pickFromMenu(user: ReturnType<typeof userEvent.setup>, name: string) {
  await user.click(screen.getByRole('button', { name: `More actions for ${NAME}` }));
  await user.click(screen.getByRole('menuitem', { name }));
}

/** Rule 6: every dialog carries the person, a minted key and the rendered organisation, or the
 * cross-tab guard and the replay silently stop working. */
function expectScoped(sent: FormData | undefined) {
  expect(sent?.get('userId')).toBe(USER);
  expect(sent?.get('contextOrganisationId')).toBe(ORG);
  expect(sent?.get('idempotencyKey')).toMatch(UUID);
}

describe('AccountLifecycleActions', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('suspends the account everywhere, with a required reason, the user, the key and the organisation', async () => {
    const user = userEvent.setup();
    suspendAccount.mockResolvedValueOnce({ ok: true });
    renderActions(['suspend', 'deactivate']);

    await pickFromMenu(user, 'Suspend account');
    const dialog = screen.getByRole('dialog', { name: `Suspend ${NAME}'s account?` });
    expect(dialog).toHaveTextContent("can't sign in to any institution they belong to");
    const reason = within(dialog).getByRole('textbox', { name: /^Reason/ });
    expect(reason).toBeRequired();
    await user.type(reason, 'Fraud review');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend account' }));

    await waitFor(() => {
      expect(suspendAccount).toHaveBeenCalledTimes(1);
    });
    const sent = suspendAccount.mock.calls[0]?.[1] as FormData;
    expectScoped(sent);
    expect(sent.get('reason')).toBe('Fraud review');
    expect(await screen.findByRole('alert')).toHaveTextContent('Account suspended');
  });

  it('makes Deactivate an alertdialog that asks for the username typed back', async () => {
    const user = userEvent.setup();
    deactivateAccount.mockResolvedValueOnce({ ok: true });
    renderActions(['suspend', 'deactivate']);

    await pickFromMenu(user, 'Deactivate account');
    const dialog = screen.getByRole('alertdialog', { name: `Deactivate ${NAME}'s account?` });
    expect(dialog).toHaveTextContent("the platform can't reactivate a deactivated account");
    expect(dialog).toHaveTextContent('every institution they belong to');
    const confirm = within(dialog).getByRole('textbox', { name: `Type ${USERNAME} to confirm` });
    expect(confirm).toBeRequired();
    await user.type(within(dialog).getByRole('textbox', { name: /^Reason/ }), 'Left the platform');
    await user.type(confirm, USERNAME);
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate account' }));

    await waitFor(() => {
      expect(deactivateAccount).toHaveBeenCalledTimes(1);
    });
    const sent = deactivateAccount.mock.calls[0]?.[1] as FormData;
    expectScoped(sent);
    expect(sent.get('username')).toBe(USERNAME);
    expect(sent.get('confirmUsername')).toBe(USERNAME);
    expect(sent.get('reason')).toBe('Left the platform');
    expect(await screen.findByRole('alert')).toHaveTextContent('Account deactivated');
  });

  it('keeps the typed reason, the typed username and the key after a refused deactivate', async () => {
    const user = userEvent.setup();
    deactivateAccount
      .mockResolvedValueOnce({
        ok: false,
        formError: 'Check the highlighted fields and try again.',
        fieldErrors: { confirmUsername: CONFIRM_USERNAME_MISMATCH },
        code: 'validation_failed',
        requestId: null,
      })
      .mockResolvedValueOnce({ ok: true });
    renderActions(['suspend', 'deactivate']);

    await pickFromMenu(user, 'Deactivate account');
    const dialog = screen.getByRole('alertdialog', { name: `Deactivate ${NAME}'s account?` });
    const confirm = within(dialog).getByRole('textbox', { name: `Type ${USERNAME} to confirm` });
    await user.type(within(dialog).getByRole('textbox', { name: /^Reason/ }), 'Left the platform');
    await user.type(confirm, 'esi');
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate account' }));

    expect(await within(dialog).findByText(CONFIRM_USERNAME_MISMATCH)).toBeInTheDocument();
    expect(confirm).toHaveValue('esi');
    // The mismatch is tied to its field: invalid, described by the message, and focused.
    expect(confirm).toBeInvalid();
    expect(confirm).toHaveAccessibleDescription(CONFIRM_USERNAME_MISMATCH);
    await waitFor(() => {
      expect(confirm).toHaveFocus();
    });
    await user.clear(confirm);
    await user.type(confirm, USERNAME);
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate account' }));
    await waitFor(() => {
      expect(deactivateAccount).toHaveBeenCalledTimes(2);
    });
    const [first, second] = deactivateAccount.mock.calls.map((call) => call[1] as FormData);
    expectScoped(first);
    expectScoped(second);
    expect(second?.get('idempotencyKey')).toBe(first?.get('idempotencyKey'));
    expect(first?.get('confirmUsername')).toBe('esi');
    expect(second?.get('confirmUsername')).toBe(USERNAME);
    expect(second?.get('reason')).toBe('Left the platform');
  });

  it('asks Reactivate for an optional reason', async () => {
    const user = userEvent.setup();
    reactivateAccount.mockResolvedValueOnce({ ok: true });
    renderActions(['reactivate']);

    await user.click(screen.getByRole('button', { name: 'Reactivate account' }));
    const dialog = screen.getByRole('dialog', { name: `Reactivate ${NAME}'s account?` });
    expect(dialog).toHaveTextContent('where their membership is active');
    expect(within(dialog).getByRole('textbox', { name: 'Reason (optional)' })).not.toBeRequired();
    await user.click(within(dialog).getByRole('button', { name: 'Reactivate account' }));

    await waitFor(() => {
      expect(reactivateAccount).toHaveBeenCalledTimes(1);
    });
    expectScoped(reactivateAccount.mock.calls[0]?.[1] as FormData);
    expect(await screen.findByRole('alert')).toHaveTextContent('Account reactivated');
  });

  it('keeps the typed reason and the key after a refused suspend', async () => {
    const user = userEvent.setup();
    suspendAccount
      .mockResolvedValueOnce({
        ok: false,
        formError: ACCOUNT_CHANGED,
        fieldErrors: {},
        code: 'conflict',
        requestId: 'req-1',
      })
      .mockResolvedValueOnce({ ok: true });
    renderActions(['suspend', 'deactivate']);

    await pickFromMenu(user, 'Suspend account');
    const dialog = screen.getByRole('dialog', { name: `Suspend ${NAME}'s account?` });
    const reason = within(dialog).getByRole('textbox', { name: /^Reason/ });
    await user.type(reason, 'Fraud review');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend account' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      `${ACCOUNT_CHANGED} Reference: req-1`,
    );
    expect(reason).toHaveValue('Fraud review');

    await user.click(within(dialog).getByRole('button', { name: 'Suspend account' }));
    await waitFor(() => {
      expect(suspendAccount).toHaveBeenCalledTimes(2);
    });
    const [first, second] = suspendAccount.mock.calls.map((call) => call[1] as FormData);
    expect(second?.get('idempotencyKey')).toBe(first?.get('idempotencyKey'));
    // The refused attempt carries the scope too.
    expectScoped(first);
    expectScoped(second);
    expect(second?.get('reason')).toBe('Fraud review');
  });

  it('is a button, not a menu of one, when a single action is open', () => {
    renderActions(['suspend']);

    expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Suspend account',
    ]);
  });

  it('moves focus to Reactivate account after a suspend', async () => {
    const user = userEvent.setup();
    suspendAccount.mockResolvedValueOnce({ ok: true });
    const { rerender } = renderActions(['suspend', 'deactivate']);

    await pickFromMenu(user, 'Suspend account');
    const dialog = screen.getByRole('dialog', { name: `Suspend ${NAME}'s account?` });
    await user.type(within(dialog).getByRole('textbox', { name: /^Reason/ }), 'Fraud review');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Account suspended');
    expectScoped(suspendAccount.mock.calls[0]?.[1] as FormData);

    // The server component swaps the action set after `refresh()`; simulate that next render.
    rerender(record(['reactivate']));

    // MUI's Dialog keeps the rest of the page aria-hidden until its exit transition finishes, so
    // the button may not be reachable by role immediately after `rerender`.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Reactivate account' })).toHaveFocus();
    });
  });

  it('moves focus to the menu after a reactivate, which leaves nothing else', async () => {
    const user = userEvent.setup();
    reactivateAccount.mockResolvedValueOnce({ ok: true });
    const { rerender } = renderActions(['reactivate']);

    await user.click(screen.getByRole('button', { name: 'Reactivate account' }));
    const dialog = screen.getByRole('dialog', { name: `Reactivate ${NAME}'s account?` });
    await user.click(within(dialog).getByRole('button', { name: 'Reactivate account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Account reactivated');
    expectScoped(reactivateAccount.mock.calls[0]?.[1] as FormData);

    rerender(record(['suspend', 'deactivate']));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: `More actions for ${NAME}` })).toHaveFocus();
    });
  });

  it('falls back to the record title after a deactivate', async () => {
    const user = userEvent.setup();
    deactivateAccount.mockResolvedValueOnce({ ok: true });
    const { rerender } = renderActions(['suspend', 'deactivate']);

    await pickFromMenu(user, 'Deactivate account');
    const dialog = screen.getByRole('alertdialog', { name: `Deactivate ${NAME}'s account?` });
    await user.type(within(dialog).getByRole('textbox', { name: /^Reason/ }), 'Left the platform');
    await user.type(
      within(dialog).getByRole('textbox', { name: `Type ${USERNAME} to confirm` }),
      USERNAME,
    );
    await user.click(within(dialog).getByRole('button', { name: 'Deactivate account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Account deactivated');
    expectScoped(deactivateAccount.mock.calls[0]?.[1] as FormData);

    // A deactivated account has no action left.
    rerender(record([]));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: NAME })).toHaveFocus();
    });
  });
});
