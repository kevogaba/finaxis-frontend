import { beforeEach, describe, expect, it, vi } from 'vitest';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { screen, waitFor, within } from '@testing-library/react';
import { renderWithProviders } from '@/test/test-utils';
import type { UserStatus } from '../user-contract';
import type { MembershipAction } from '../user-rules';
import type { MembershipEdit } from './edit-membership-dialog';
import { UserLifecycleActions } from './user-lifecycle-actions';

const {
  approveMembership,
  reactivateMembership,
  resendInvitation,
  retryInvitation,
  revokeMembership,
  suspendMembership,
} = vi.hoisted(() => ({
  approveMembership: vi.fn(),
  reactivateMembership: vi.fn(),
  resendInvitation: vi.fn(),
  retryInvitation: vi.fn(),
  revokeMembership: vi.fn(),
  suspendMembership: vi.fn(),
}));
vi.mock('../membership-actions', () => ({
  approveMembership: (...args: unknown[]) => approveMembership(...args) as unknown,
  reactivateMembership: (...args: unknown[]) => reactivateMembership(...args) as unknown,
  resendInvitation: (...args: unknown[]) => resendInvitation(...args) as unknown,
  retryInvitation: (...args: unknown[]) => retryInvitation(...args) as unknown,
  revokeMembership: (...args: unknown[]) => revokeMembership(...args) as unknown,
  suspendMembership: (...args: unknown[]) => suspendMembership(...args) as unknown,
  updateMembership: vi.fn(),
}));

const MEMBERSHIP = '10000000-0000-4000-8000-000000000004';
const ORG = '55555555-5555-4555-8555-555555555555';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const NAME = 'Amina Odhiambo';

interface Overrides {
  actions: readonly MembershipAction[];
  edit?: MembershipEdit | null;
  /** The user's account status as the page rendered it; omitted, the prop is not passed at all. */
  userStatus?: UserStatus;
}

/** The hero's slot: the record title is the page's `h1`, the focus fallback's target. */
const record = ({ actions, edit, userStatus }: Overrides) => (
  <main>
    <h1>{NAME}</h1>
    <UserLifecycleActions
      membershipId={MEMBERSHIP}
      userName={NAME}
      actions={actions}
      edit={edit}
      userStatus={userStatus}
      contextOrganisationId={ORG}
    />
  </main>
);
const renderActions = (overrides: Overrides) => renderWithProviders(record(overrides));

/** Rule 6: every dialog carries the membership, a minted key and the rendered organisation, or the
 * cross-tab guard and the replay silently stop working. */
function expectScoped(sent: FormData | undefined) {
  expect(sent?.get('membershipId')).toBe(MEMBERSHIP);
  expect(sent?.get('contextOrganisationId')).toBe(ORG);
  expect(sent?.get('idempotencyKey')).toMatch(UUID);
}

/** Opens the header's menu and picks an action from it. */
async function pick(user: UserEvent, subject: string, item: string) {
  await user.click(screen.getByRole('button', { name: `More actions for ${subject}` }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
}

describe('UserLifecycleActions', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('approves with an optional remark, carrying the membership, key and organisation (I2)', async () => {
    const user = userEvent.setup();
    approveMembership.mockResolvedValueOnce({ ok: true });
    renderActions({ actions: ['approve', 'reject'] });

    await user.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = screen.getByRole('dialog', { name: `Approve ${NAME}?` });
    // Decision Q7 (BG-01): one optional field, labelled once as optional.
    const remark = within(dialog).getByRole('textbox', { name: 'Remark (optional)' });
    expect(remark).not.toBeRequired();
    expect(remark).toHaveAccessibleDescription('Recorded with the approval. Up to 500 characters.');
    await user.type(remark, 'Signed form on file');
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));

    await waitFor(() => {
      expect(approveMembership).toHaveBeenCalledTimes(1);
    });
    const sent = approveMembership.mock.calls[0]?.[1] as FormData;
    expectScoped(sent);
    expect(sent.get('reason')).toBe('Signed form on file');
    expect(await screen.findByRole('alert')).toHaveTextContent('Approval recorded');
  });

  it('keeps the key and the remark after a failed approval, and retries with them', async () => {
    const user = userEvent.setup();
    approveMembership
      .mockResolvedValueOnce({
        ok: false,
        formError: 'Refused.',
        fieldErrors: {},
        code: 'conflict',
        requestId: 'req-9',
      })
      .mockResolvedValueOnce({ ok: true });
    renderActions({ actions: ['approve', 'reject'] });

    await user.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = screen.getByRole('dialog', { name: `Approve ${NAME}?` });
    const remark = within(dialog).getByRole('textbox', { name: 'Remark (optional)' });
    await user.type(remark, 'Signed form on file');
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Reference: req-9');
    expect(remark).toHaveValue('Signed form on file');

    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    await waitFor(() => {
      expect(approveMembership).toHaveBeenCalledTimes(2);
    });
    const [first, second] = approveMembership.mock.calls.map((call) => call[1] as FormData);
    expect(second?.get('idempotencyKey')).toBe(first?.get('idempotencyKey'));
    expect(second?.get('reason')).toBe('Signed form on file');
    expectScoped(second);
  });

  it('makes Reject & revoke an alertdialog that says they can come back, with a required reason', async () => {
    const user = userEvent.setup();
    revokeMembership.mockResolvedValueOnce({ ok: true });
    renderActions({ actions: ['approve', 'reject'], userStatus: 'DRAFT' });

    await user.click(screen.getByRole('button', { name: 'Reject & revoke' }));
    const dialog = screen.getByRole('alertdialog', { name: `Reject and revoke ${NAME}?` });
    // BG-28: a revoked member can be re-invited, so nothing calls it permanent.
    expect(dialog).toHaveTextContent(
      'The membership is revoked with every role and branch assignment it was given. They can be invited again later.',
    );
    expect(dialog).not.toHaveTextContent(/permanent|never/);
    const reason = within(dialog).getByRole('textbox', { name: /^Reason/ });
    expect(reason).toBeRequired();
    expect(within(dialog).getByRole('button', { name: 'Reject & revoke' })).toHaveClass(
      'MuiButton-colorError',
    );

    await user.type(reason, 'Not our member');
    await user.click(within(dialog).getByRole('button', { name: 'Reject & revoke' }));
    await waitFor(() => {
      expect(revokeMembership).toHaveBeenCalledTimes(1);
    });
    const sent = revokeMembership.mock.calls[0]?.[1] as FormData;
    expectScoped(sent);
    expect(sent.get('reason')).toBe('Not our member');
    // Layer 12, P-3: the action refuses it once the membership is no longer pending (a revoked one
    // goes through).
    expect(sent.get('expectedStatus')).toBe('PENDING_APPROVAL');
    // A 202 approval keeps the membership pending and moves only the user, so the action also needs
    // the user's status as this page rendered it.
    expect(sent.get('expectedUserStatus')).toBe('DRAFT');
    expect(await screen.findByRole('alert')).toHaveTextContent('Membership revoked');
  });

  it('names the rendered user status as it was, including a record shown as provisioning', async () => {
    const user = userEvent.setup();
    revokeMembership.mockResolvedValueOnce({ ok: true });
    renderActions({ actions: ['reject'], userStatus: 'PROVISIONING_IDP' });

    await user.click(screen.getByRole('button', { name: 'Reject & revoke' }));
    const dialog = screen.getByRole('alertdialog', { name: `Reject and revoke ${NAME}?` });
    await user.type(within(dialog).getByRole('textbox', { name: /^Reason/ }), 'Not our member');
    await user.click(within(dialog).getByRole('button', { name: 'Reject & revoke' }));

    await waitFor(() => {
      expect(revokeMembership).toHaveBeenCalledTimes(1);
    });
    const sent = revokeMembership.mock.calls[0]?.[1] as FormData;
    expectScoped(sent);
    expect(sent.get('expectedUserStatus')).toBe('PROVISIONING_IDP');
  });

  it('sends no expected user status when the page names none', async () => {
    const user = userEvent.setup();
    revokeMembership.mockResolvedValueOnce({ ok: true });
    renderActions({ actions: ['reject'] });

    await user.click(screen.getByRole('button', { name: 'Reject & revoke' }));
    const dialog = screen.getByRole('alertdialog', { name: `Reject and revoke ${NAME}?` });
    await user.type(within(dialog).getByRole('textbox', { name: /^Reason/ }), 'Not our member');
    await user.click(within(dialog).getByRole('button', { name: 'Reject & revoke' }));

    await waitFor(() => {
      expect(revokeMembership).toHaveBeenCalledTimes(1);
    });
    const sent = revokeMembership.mock.calls[0]?.[1] as FormData;
    expectScoped(sent);
    expect(sent.get('expectedStatus')).toBe('PENDING_APPROVAL');
    expect(sent.get('expectedUserStatus')).toBeNull();
  });

  it('puts Edit membership beside the menu that holds Suspend and Revoke, last and in red', async () => {
    const user = userEvent.setup();
    renderActions({
      actions: ['resend', 'suspend', 'revoke'],
      edit: { membershipType: 'STAFF', primaryBranchId: null, branches: [], branchHint: 'Hint' },
    });

    expect(screen.getByRole('button', { name: 'Edit membership' })).toHaveClass(
      'MuiButton-outlined',
    );
    await user.click(screen.getByRole('button', { name: `More actions for ${NAME}` }));
    const items = await screen.findAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Resend invitation',
      'Suspend',
      'Revoke',
    ]);
    await user.keyboard('{Escape}');
    await user.click(await screen.findByRole('button', { name: 'Edit membership' }));
    expect(screen.getByRole('dialog', { name: `Edit ${NAME}'s membership` })).toBeInTheDocument();
  });

  it('puts Reject & revoke beside a filled Approve, with Edit membership in the menu', async () => {
    const user = userEvent.setup();
    renderActions({
      actions: ['approve', 'reject'],
      edit: { membershipType: 'STAFF', primaryBranchId: null, branches: [], branchHint: 'Hint' },
    });

    expect(screen.getByRole('button', { name: 'Reject & revoke' })).toHaveClass(
      'MuiButton-outlined',
    );
    expect(screen.getByRole('button', { name: 'Approve' })).toHaveClass('MuiButton-contained');
    await pick(user, NAME, 'Edit membership');
    expect(screen.getByRole('dialog', { name: `Edit ${NAME}'s membership` })).toBeInTheDocument();
  });

  it('keeps the typed reason and the key after a refused suspend', async () => {
    const user = userEvent.setup();
    suspendMembership
      .mockResolvedValueOnce({
        ok: false,
        formError: 'Refused',
        fieldErrors: {},
        code: 'conflict',
        requestId: 'req-1',
      })
      .mockResolvedValueOnce({ ok: true });
    renderActions({ actions: ['suspend', 'revoke'] });

    await pick(user, NAME, 'Suspend');
    const dialog = screen.getByRole('dialog', { name: `Suspend ${NAME}?` });
    const reason = within(dialog).getByRole('textbox', { name: /^Reason/ });
    expect(reason).toBeRequired();
    await user.type(reason, 'Cash audit');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Refused Reference: req-1');
    expect(reason).toHaveValue('Cash audit');

    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    await waitFor(() => {
      expect(suspendMembership).toHaveBeenCalledTimes(2);
    });
    const [first, second] = suspendMembership.mock.calls.map((call) => call[1] as FormData);
    expect(second?.get('idempotencyKey')).toBe(first?.get('idempotencyKey'));
    // The refused attempt carries the scope too.
    expectScoped(first);
    expectScoped(second);
    expect(second?.get('reason')).toBe('Cash audit');
  });

  it('asks Reactivate for an optional reason', async () => {
    const user = userEvent.setup();
    reactivateMembership.mockResolvedValueOnce({ ok: true });
    renderActions({ actions: ['reactivate', 'revoke'] });

    await user.click(screen.getByRole('button', { name: 'Reactivate' }));
    const dialog = screen.getByRole('dialog', { name: `Reactivate ${NAME}?` });
    expect(within(dialog).getByRole('textbox', { name: 'Reason (optional)' })).not.toBeRequired();
    await user.click(within(dialog).getByRole('button', { name: 'Reactivate' }));

    await waitFor(() => {
      expect(reactivateMembership).toHaveBeenCalledTimes(1);
    });
    expectScoped(reactivateMembership.mock.calls[0]?.[1] as FormData);
    expect(await screen.findByRole('alert')).toHaveTextContent('Membership reactivated');
  });

  it('keeps focus on the menu an action was picked from after a transition', async () => {
    const user = userEvent.setup();
    suspendMembership.mockResolvedValueOnce({ ok: true });
    const { rerender } = renderActions({ actions: ['suspend', 'revoke'] });

    await pick(user, NAME, 'Suspend');
    const dialog = screen.getByRole('dialog', { name: `Suspend ${NAME}?` });
    await user.type(within(dialog).getByRole('textbox', { name: /^Reason/ }), 'Cash audit');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Membership suspended');
    expectScoped(suspendMembership.mock.calls[0]?.[1] as FormData);

    // The server component swaps the action set after `refresh()`; simulate that next render.
    rerender(record({ actions: ['reactivate', 'revoke'] }));

    // MUI's Dialog keeps the rest of the page aria-hidden until its exit transition finishes, so
    // the button may not be reachable by role immediately after `rerender`.
    await waitFor(() => {
      expect(screen.getByRole('button', { name: `More actions for ${NAME}` })).toHaveFocus();
    });
  });

  it('falls back to the record title when nothing is open to the holder after a transition', async () => {
    const user = userEvent.setup();
    suspendMembership.mockResolvedValueOnce({ ok: true });
    const { rerender } = renderActions({ actions: ['suspend', 'revoke'] });

    await pick(user, NAME, 'Suspend');
    const dialog = screen.getByRole('dialog', { name: `Suspend ${NAME}?` });
    await user.type(within(dialog).getByRole('textbox', { name: /^Reason/ }), 'Cash audit');
    await user.click(within(dialog).getByRole('button', { name: 'Suspend' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Membership suspended');
    expectScoped(suspendMembership.mock.calls[0]?.[1] as FormData);

    // The component stays mounted with nothing to show, so no unmount runs the cleanup.
    rerender(record({ actions: [] }));

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: NAME })).toHaveFocus();
    });
  });

  it('falls back to the record title when no action remains', async () => {
    const user = userEvent.setup();
    revokeMembership.mockResolvedValueOnce({ ok: true });
    const { rerender } = renderActions({ actions: ['suspend', 'revoke'], userStatus: 'ACTIVE' });

    await pick(user, NAME, 'Revoke');
    const dialog = screen.getByRole('alertdialog', { name: `Revoke ${NAME}'s membership?` });
    expect(dialog).toHaveTextContent(
      `${NAME} loses access to this institution, and every role and branch assignment here is revoked with it. They can be invited again later.`,
    );
    expect(dialog).not.toHaveTextContent(/permanent|never/);
    const reason = within(dialog).getByRole('textbox', { name: /^Reason/ });
    expect(reason).toBeRequired();
    await user.type(reason, 'Left the SACCO');
    await user.click(within(dialog).getByRole('button', { name: 'Revoke' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Membership revoked');
    expectScoped(revokeMembership.mock.calls[0]?.[1] as FormData);
    // A plain Revoke names no expected status: any non-terminal membership may be revoked.
    expect((revokeMembership.mock.calls[0]?.[1] as FormData).get('expectedStatus')).toBeNull();
    expect((revokeMembership.mock.calls[0]?.[1] as FormData).get('expectedUserStatus')).toBeNull();

    // A revoked membership has no action left, so the layout drops the whole component.
    rerender(
      <main>
        <h1>{NAME}</h1>
      </main>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: NAME })).toHaveFocus();
    });
  });

  // BG-11: Retry provisioning, a confirmation with no field (ConfirmDialog).
  it('retries provisioning through a confirmation, carrying the membership, key and organisation', async () => {
    const user = userEvent.setup();
    retryInvitation.mockResolvedValueOnce({ ok: true });
    const { rerender } = renderActions({ actions: ['retry', 'reject'] });

    const retry = screen.getByRole('button', { name: 'Retry provisioning' });
    expect(retry).toHaveClass('MuiButton-contained', 'MuiButton-colorPrimary');
    await user.click(retry);
    const dialog = screen.getByRole('dialog', {
      name: `Retry identity provisioning for ${NAME}?`,
    });
    expect(dialog).toHaveAccessibleDescription(
      "We'll ask the identity provider to create their account again.",
    );
    expect(within(dialog).queryByRole('textbox')).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(retryInvitation).toHaveBeenCalledTimes(1);
    });
    expectScoped(retryInvitation.mock.calls[0]?.[1] as FormData);
    expect(await screen.findByRole('alert')).toHaveTextContent('Provisioning retried');

    // In progress again: Retry goes, so focus lands on the action that remains.
    rerender(record({ actions: ['reject'] }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Reject & revoke' })).toHaveFocus();
    });
  });

  // Review Focus 1 and 2: a refusal keeps the dialog open with its words, and a retry replays.
  it('keeps the key after a refused retry, and sends it again', async () => {
    const user = userEvent.setup();
    retryInvitation
      .mockResolvedValueOnce({
        ok: false,
        formError: "Provisioning can't be retried now. Refresh to see where it stands.",
        fieldErrors: {},
        code: 'conflict',
        requestId: 'req-4',
      })
      .mockResolvedValueOnce({ ok: true });
    renderActions({ actions: ['retry', 'reject'] });

    await user.click(screen.getByRole('button', { name: 'Retry provisioning' }));
    const dialog = screen.getByRole('dialog', {
      name: `Retry identity provisioning for ${NAME}?`,
    });
    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      "Provisioning can't be retried now. Refresh to see where it stands. Reference: req-4",
    );

    await user.click(within(dialog).getByRole('button', { name: 'Retry' }));
    await waitFor(() => {
      expect(retryInvitation).toHaveBeenCalledTimes(2);
    });
    const [first, second] = retryInvitation.mock.calls.map((call) => call[1] as FormData);
    expect(second?.get('idempotencyKey')).toBe(first?.get('idempotencyKey'));
    expectScoped(second);
  });

  it('resends the invitation, saying what the email asks and how long the link lasts (BG-25)', async () => {
    const user = userEvent.setup();
    resendInvitation.mockResolvedValueOnce({ ok: true });
    const { rerender } = renderActions({ actions: ['resend', 'suspend', 'revoke'] });

    await pick(user, NAME, 'Resend invitation');
    const dialog = screen.getByRole('dialog', { name: `Resend ${NAME}'s invitation?` });
    expect(dialog).toHaveAccessibleDescription(
      'The identity provider emails them a new link to verify their address and set a password. The link lasts 72 hours. Delivery depends on how the platform is set up.',
    );
    await user.click(within(dialog).getByRole('button', { name: 'Resend' }));

    await waitFor(() => {
      expect(resendInvitation).toHaveBeenCalledTimes(1);
    });
    expectScoped(resendInvitation.mock.calls[0]?.[1] as FormData);
    expect(await screen.findByRole('alert')).toHaveTextContent('Invitation resent');

    // The same actions after the refresh: the closing dialog gave focus back to the menu button,
    // and it stays there.
    rerender(record({ actions: ['resend', 'suspend', 'revoke'] }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: `More actions for ${NAME}` })).toHaveFocus();
    });
  });

  // Review (should-fix 2): Resend leaves the set as it was, so its success must not linger for a
  // later refresh that does change it, or for leaving the record, to move focus.
  it('moves no focus on a later change to the actions after a Resend', async () => {
    const user = userEvent.setup();
    resendInvitation.mockResolvedValueOnce({ ok: true });
    const { rerender } = renderActions({ actions: ['resend', 'suspend', 'revoke'] });

    await pick(user, NAME, 'Resend invitation');
    const dialog = screen.getByRole('dialog', { name: `Resend ${NAME}'s invitation?` });
    await user.click(within(dialog).getByRole('button', { name: 'Resend' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Invitation resent');
    // Resend's own refresh: the same set.
    rerender(record({ actions: ['resend', 'suspend', 'revoke'] }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: `More actions for ${NAME}` })).toHaveFocus();
    });

    // The person moves on, then a later refresh (they signed in, say) drops Resend.
    screen.getByRole('button', { name: `More actions for ${NAME}` }).blur();
    expect(document.body).toHaveFocus();
    rerender(record({ actions: ['suspend', 'revoke'] }));
    expect(document.body).toHaveFocus();
  });

  it('mints a fresh key for each opening after a success', async () => {
    const user = userEvent.setup();
    resendInvitation.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({
      ok: false,
      formError:
        'Their account was set up, or an invitation sent, moments ago. Try again in a few minutes.',
      fieldErrors: {},
      code: 'lifecycle.invitation_resend_too_soon',
      requestId: null,
    });
    renderActions({ actions: ['resend', 'suspend', 'revoke'] });
    const resend = async () => {
      // MUI keeps the page aria-hidden until a closing dialog's exit transition ends.
      await screen.findByRole('button', { name: `More actions for ${NAME}` });
      await pick(user, NAME, 'Resend invitation');
      const dialog = screen.getByRole('dialog', { name: `Resend ${NAME}'s invitation?` });
      await user.click(within(dialog).getByRole('button', { name: 'Resend' }));
      return dialog;
    };

    await resend();
    expect(await screen.findByRole('alert')).toHaveTextContent('Invitation resent');
    const dialog = await resend();
    expect(
      await within(dialog).findByText(
        'Their account was set up, or an invitation sent, moments ago. Try again in a few minutes.',
      ),
    ).toBeInTheDocument();
    const [first, second] = resendInvitation.mock.calls.map((call) => call[1] as FormData);
    expect(second?.get('idempotencyKey')).toMatch(UUID);
    expect(second?.get('idempotencyKey')).not.toBe(first?.get('idempotencyKey'));
  });
});
