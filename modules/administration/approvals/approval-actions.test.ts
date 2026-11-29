import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BackendApiError } from '@/auth/backend-api';
import {
  accountBlockedNote,
  APPROVE_CONFLICT,
  APPROVE_FORBIDDEN,
  APPROVE_NOT_FOUND,
  REVOKE_CONFLICT,
} from '@/modules/administration/users/user-rules';
import { APPROVAL_CHANGED } from './approval-copy';

const { apiPost, getAuthenticatedUser, getCurrentContextProfile, getMembership, getUser, refresh } =
  vi.hoisted(() => ({
    apiPost: vi.fn((_path: string, _body: Record<string, unknown>, _key: string) =>
      Promise.resolve<unknown>({}),
    ),
    getAuthenticatedUser: vi.fn(),
    getCurrentContextProfile: vi.fn(),
    getMembership: vi.fn(),
    getUser: vi.fn(),
    refresh: vi.fn(),
  }));
vi.mock('@/config/env.server', () => ({ serverEnv: {} }));
vi.mock('@/lib/api/tenant-api', () => ({
  apiPost: (path: string, body: Record<string, unknown>, key: string) => apiPost(path, body, key),
}));
// The real runServerAction runs here (the guards are the point), so its own reads are mocked.
vi.mock('next/cache', () => ({ refresh: () => refresh() as unknown }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(new Headers()) }));
vi.mock('next/navigation', () => ({
  redirect: vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT:${to}`);
  }),
  unstable_rethrow: vi.fn(),
}));
vi.mock('@/auth/get-authenticated-user', () => ({
  getAuthenticatedUser: () => getAuthenticatedUser() as unknown,
}));
vi.mock('@/auth/context-service', () => ({
  getCurrentContextProfile: () => getCurrentContextProfile() as unknown,
}));
vi.mock('@/modules/administration/users/user-service', () => ({
  getMembership: (id: string) => getMembership(id) as unknown,
  getUser: (id: string) => getUser(id) as unknown,
}));

const actions = await import('./approval-actions');

// Distinct first blocks, so a short id names its id; lettered, so upper case differs.
const ME = 'a1000000-0000-4000-8000-0000000000aa';
const USER = 'c3000000-0000-4000-8000-0000000000cc';
const MEMBERSHIP = 'd4000000-0000-4000-8000-0000000000dd';
const ORGANISATION = 'f6000000-0000-4000-8000-0000000000ff';
const OTHER_ORGANISATION = '17000000-0000-4000-8000-000000000011';
const KEY = '0b6f2f3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const ALL_CODES = ['user.approve', 'user.view', 'membership.view', 'membership.revoke'];

function resolved(permissions: string[] = ALL_CODES) {
  return {
    kind: 'resolved',
    profile: { user_id: ME, permissions },
    context: {
      organization: { id: ORGANISATION, name: 'Greenfield Teachers SACCO' },
      branch: null,
    },
  };
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  Object.entries(fields).forEach(([name, value]) => {
    data.set(name, value);
  });
  return data;
}

// The URL id may be upper-case; every write uses the backend's lower-case id.
const membershipForm = (extra: Record<string, string> = {}) =>
  form({
    idempotencyKey: KEY,
    membershipId: MEMBERSHIP.toUpperCase(),
    contextOrganisationId: ORGANISATION,
    ...extra,
  });

/** `invitation`: the membership detail's `invitation.status` (BG-11); absent, it reads as unknown. */
function pending(
  membershipStatus = 'PENDING_APPROVAL',
  userStatus = 'ACTIVE',
  invitation: string | null = null,
) {
  getMembership.mockResolvedValue({
    id: MEMBERSHIP,
    userId: USER,
    status: membershipStatus,
    invitation: invitation === null ? null : { status: invitation },
  });
  getUser.mockResolvedValue({ id: USER, userStatus, membershipStatus });
}

describe('the user decisions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Drains the once-queued answers a refused decision never reached, so they can't leak into
    // the next test.
    apiPost.mockReset();
    getAuthenticatedUser.mockResolvedValue({ id: 'session-user' });
    getCurrentContextProfile.mockResolvedValue(resolved());
    pending();
  });

  describe('approveUser', () => {
    it('approves the membership the backend names, by its lower-cased id, with {} and the form key', async () => {
      await actions.approveUser(null, membershipForm());
      expect(getMembership).toHaveBeenCalledExactlyOnceWith(MEMBERSHIP);
      expect(getUser).toHaveBeenCalledExactlyOnceWith(USER);
      expect(apiPost).toHaveBeenCalledExactlyOnceWith(
        `/api/v1/tenant/memberships/${MEMBERSHIP}/activate`,
        {},
        KEY,
      );
      expect(refresh).toHaveBeenCalledTimes(1);
    });

    // Decision Q7 (BG-01): an optional remark, sent only when it isn't blank.
    it.each([
      [
        'a remark',
        '  Checked against the signed form  ',
        { reason: 'Checked against the signed form' },
      ],
      ['a blank remark', '   ', {}],
      ['exactly 500 characters', 'x'.repeat(500), { reason: 'x'.repeat(500) }],
    ])('sends %s trimmed, or {} when blank', async (_case, reason, body) => {
      await actions.approveUser(null, membershipForm({ reason }));
      expect(apiPost).toHaveBeenCalledExactlyOnceWith(
        `/api/v1/tenant/memberships/${MEMBERSHIP}/activate`,
        body,
        KEY,
      );
    });

    it('refuses a remark over 500 characters as a field error, before any read', async () => {
      const result = await actions.approveUser(null, membershipForm({ reason: 'x'.repeat(501) }));
      expect(result).toMatchObject({
        ok: false,
        code: 'validation_failed',
        fieldErrors: { reason: 'Keep the remark to 500 characters or fewer.' },
      });
      expect(getMembership).not.toHaveBeenCalled();
      expect(apiPost).not.toHaveBeenCalled();
    });

    it.each([
      ['a 200 (ACTIVE)', { membership_status: 'ACTIVE', user_status: 'ACTIVE' }, 'active'],
      [
        'a 202 (identity provisioning)',
        { membership_status: 'PENDING_APPROVAL', user_status: 'PROVISIONING_IDP' },
        'provisioning',
      ],
      ['an unreadable echo', { status: 'ok' }, 'recorded'],
      ['no echo', undefined, 'recorded'],
    ])('reads which way it went from %s', async (_case, echo, outcome) => {
      apiPost.mockResolvedValueOnce(echo);
      await expect(actions.approveUser(null, membershipForm())).resolves.toEqual({
        ok: true,
        outcome,
      });
    });

    it.each([
      [
        'a blocked account',
        'PENDING_APPROVAL',
        'SUSPENDED',
        'account_blocked',
        // The same words as the disabled caption: one name for the account's state.
        accountBlockedNote('SUSPENDED'),
      ],
      [
        'a locked account',
        'PENDING_APPROVAL',
        'LOCKED',
        'account_blocked',
        accountBlockedNote('LOCKED'),
      ],
      ['a revoked membership', 'REVOKED', 'ACTIVE', 'approval_changed', APPROVAL_CHANGED],
      ['a suspended membership', 'SUSPENDED', 'ACTIVE', 'approval_changed', APPROVAL_CHANGED],
    ])('refuses %s before any write', async (_case, membership, user, code, formError) => {
      pending(membership, user);
      await expect(actions.approveUser(null, membershipForm())).resolves.toMatchObject({
        ok: false,
        code,
        formError,
      });
      expect(apiPost).not.toHaveBeenCalled();
      expect(refresh).not.toHaveBeenCalled();
    });

    // An approval's own end states: the page keeps the form's key after a lost response, so the
    // backend replays the stored answer instead of the page refusing the retry.
    it.each([
      [
        'an approved membership (ACTIVE)',
        'ACTIVE',
        'ACTIVE',
        { membership_status: 'ACTIVE', user_status: 'ACTIVE' },
        'active',
      ],
      [
        'an approval provisioning (202)',
        'PENDING_APPROVAL',
        'PROVISIONING_IDP',
        { membership_status: 'PENDING_APPROVAL', user_status: 'PROVISIONING_IDP' },
        'provisioning',
      ],
    ])(
      'lets %s through, posting once with the same key and reading its echo',
      async (_case, membership, user, echo, outcome) => {
        pending(membership, user);
        apiPost.mockResolvedValueOnce(echo);
        await expect(actions.approveUser(null, membershipForm())).resolves.toEqual({
          ok: true,
          outcome,
        });
        expect(apiPost).toHaveBeenCalledExactlyOnceWith(
          `/api/v1/tenant/memberships/${MEMBERSHIP}/activate`,
          {},
          KEY,
        );
        expect(refresh).toHaveBeenCalledTimes(1);
      },
    );

    it.each([
      ['an approved membership (ACTIVE)', 'ACTIVE', 'ACTIVE'],
      ['an approval provisioning', 'PENDING_APPROVAL', 'PROVISIONING_IDP'],
    ])(
      'reads a refused POST from %s as changed, not as a failed approval',
      async (_case, membership, user) => {
        pending(membership, user);
        // BG-07: someone else's approval of an ACTIVE membership is a 409.
        apiPost.mockRejectedValueOnce(
          new BackendApiError(409, { code: 'conflict', requestId: 'req-x' }),
        );
        await expect(actions.approveUser(null, membershipForm())).resolves.toMatchObject({
          ok: false,
          code: 'approval_changed',
          formError: APPROVAL_CHANGED,
        });
        expect(apiPost).toHaveBeenCalledTimes(1);
        expect(refresh).not.toHaveBeenCalled();
      },
    );

    // Codex P2 on #124: the guard reads the membership's `invitation`, as the approval page does. A
    // re-invited member (ADR 0037) waits behind PROVISIONING_IDP with AWAITING_APPROVAL: no approval
    // has run, so Approve posts as for any pending member, and a 409 is its own conflict.
    it('approves a re-invited member awaiting approval as a pending one, not as an end state', async () => {
      pending('PENDING_APPROVAL', 'PROVISIONING_IDP', 'AWAITING_APPROVAL');
      apiPost.mockRejectedValueOnce(
        new BackendApiError(409, { code: 'conflict', requestId: 'req-r' }),
      );
      await expect(actions.approveUser(null, membershipForm())).resolves.toMatchObject({
        ok: false,
        code: 'conflict',
        formError: APPROVE_CONFLICT,
        requestId: 'req-r',
      });
      expect(apiPost).toHaveBeenCalledExactlyOnceWith(
        `/api/v1/tenant/memberships/${MEMBERSHIP}/activate`,
        {},
        KEY,
      );
    });

    it('posts a re-invited member awaiting approval, reading the 202 echo', async () => {
      pending('PENDING_APPROVAL', 'PROVISIONING_IDP', 'AWAITING_APPROVAL');
      apiPost.mockResolvedValueOnce({
        membership_status: 'PENDING_APPROVAL',
        user_status: 'PROVISIONING_IDP',
      });
      await expect(actions.approveUser(null, membershipForm())).resolves.toEqual({
        ok: true,
        outcome: 'provisioning',
      });
      expect(apiPost).toHaveBeenCalledTimes(1);
    });

    // An approved identity, in progress, failed or done, is still the approval's own end state: a
    // same-key retry replays it, and anyone else's answer reads as changed.
    it.each(['IN_PROGRESS', 'FAILED', 'COMPLETED', null])(
      'keeps an approval provisioning with invitation %s as an end state',
      async (invitation) => {
        pending('PENDING_APPROVAL', 'PROVISIONING_IDP', invitation);
        apiPost.mockRejectedValueOnce(
          new BackendApiError(409, { code: 'conflict', requestId: 'req-e' }),
        );
        await expect(actions.approveUser(null, membershipForm())).resolves.toMatchObject({
          ok: false,
          code: 'approval_changed',
          formError: APPROVAL_CHANGED,
        });
        expect(apiPost).toHaveBeenCalledExactlyOnceWith(
          `/api/v1/tenant/memberships/${MEMBERSHIP}/activate`,
          {},
          KEY,
        );
      },
    );

    it.each([
      ['an approved membership (ACTIVE)', 'ACTIVE', 'ACTIVE'],
      ['an approval provisioning', 'PENDING_APPROVAL', 'PROVISIONING_IDP'],
    ])('keeps a 403 from %s as the permission refusal', async (_case, membership, user) => {
      pending(membership, user);
      apiPost.mockRejectedValueOnce(
        new BackendApiError(403, { code: 'forbidden', requestId: 'req-y' }),
      );
      await expect(actions.approveUser(null, membershipForm())).resolves.toMatchObject({
        ok: false,
        code: 'forbidden',
        formError: APPROVE_FORBIDDEN,
        requestId: 'req-y',
      });
    });

    it.each([
      ['a lost session', new BackendApiError(401), 'NEXT_REDIRECT:/login?reason=session_expired'],
      [
        'a stale context',
        new BackendApiError(403, { code: 'invalid_active_tenant_context' }),
        'NEXT_REDIRECT:/select-context',
      ],
    ])(
      'redirects %s from an approved membership’s POST, not a changed reading',
      async (_case, error, to) => {
        pending('ACTIVE', 'ACTIVE');
        apiPost.mockRejectedValueOnce(error);
        await expect(actions.approveUser(null, membershipForm())).rejects.toThrow(to);
        expect(refresh).not.toHaveBeenCalled();
      },
    );

    it('fails closed when nobody can say who is deciding (no resolved profile)', async () => {
      getCurrentContextProfile.mockResolvedValue({
        kind: 'redirect-to-context-selection',
        reason: 'invalid-context',
      });
      // No cross-tab field, so the action's own check is the one that runs.
      const submitted = form({ idempotencyKey: KEY, membershipId: MEMBERSHIP });
      await expect(actions.approveUser(null, submitted)).rejects.toThrow(
        'NEXT_REDIRECT:/select-context',
      );
      expect(getMembership).not.toHaveBeenCalled();
      expect(apiPost).not.toHaveBeenCalled();
    });

    it.each([
      [404, 'resource_not_found', APPROVE_NOT_FOUND],
      [409, 'conflict', APPROVE_CONFLICT],
    ])(
      'explains a %i %s by its code, keeping the reference (BG-07)',
      async (status, code, copy) => {
        apiPost.mockRejectedValueOnce(new BackendApiError(status, { code, requestId: 'req-3' }));
        await expect(actions.approveUser(null, membershipForm())).resolves.toEqual({
          ok: false,
          formError: copy,
          fieldErrors: {},
          code,
          requestId: 'req-3',
        });
      },
    );

    it.each([
      [
        'lifecycle.approver_is_membership_maker',
        'You invited this person, so someone else must approve them.',
      ],
      ['lifecycle.approver_is_membership_beneficiary', "You can't approve your own membership."],
    ])(
      'names the platform’s %s refusal by its code, not as a permission (BG-08)',
      async (code, copy) => {
        // No pre-write maker refusal: a switch may let the inviter approve, so the platform decides
        // (decision Q4) and its named refusal explains itself.
        apiPost.mockRejectedValueOnce(new BackendApiError(403, { code, requestId: 'req-m' }));
        await expect(actions.approveUser(null, membershipForm())).resolves.toMatchObject({
          ok: false,
          code,
          formError: copy,
          requestId: 'req-m',
        });
      },
    );

    // Review Focus 1: a request decided elsewhere while the dialog was open.
    it('explains a membership decided elsewhere with the 409 copy, and a retry reuses the minted key', async () => {
      apiPost.mockRejectedValueOnce(
        new BackendApiError(409, { code: 'conflict', requestId: 'req-d' }),
      );
      const first = await actions.approveUser(null, membershipForm({ reason: 'Form checked' }));
      // A failure, never a thrown error: the dialog stays open with its own state.
      expect(first).toMatchObject({ ok: false, formError: APPROVE_CONFLICT, requestId: 'req-d' });
      expect(refresh).not.toHaveBeenCalled();

      // The dialog resubmits the same form, so the retry carries the key it minted on open and
      // the remark it kept. The action only forwards them; that the dialog keeps both across a
      // failed submit is pinned in components/data-display/reason-dialog.test.tsx.
      await actions.approveUser(null, membershipForm({ reason: 'Form checked' }));
      expect(apiPost.mock.calls.map(([, body, key]) => [body, key])).toEqual([
        [{ reason: 'Form checked' }, KEY],
        [{ reason: 'Form checked' }, KEY],
      ]);
    });

    it('refuses a submit after an organisation switch, before any read', async () => {
      getCurrentContextProfile.mockResolvedValue({
        ...resolved(),
        context: { organization: { id: OTHER_ORGANISATION }, branch: null },
      });
      await expect(actions.approveUser(null, membershipForm())).resolves.toMatchObject({
        ok: false,
        code: 'context_changed',
      });
      expect(getMembership).not.toHaveBeenCalled();
      expect(apiPost).not.toHaveBeenCalled();
    });

    it.each(['../x', '', `${MEMBERSHIP}/../revoke`])(
      'refuses the membership id %j with no read',
      async (membershipId) => {
        const result = await actions.approveUser(null, membershipForm({ membershipId }));
        expect(result).toMatchObject({ ok: false, code: 'validation_failed' });
        expect(getMembership).not.toHaveBeenCalled();
      },
    );
  });

  describe('rejectUser', () => {
    it('fails closed when nobody can say who is deciding (no resolved profile)', async () => {
      getCurrentContextProfile.mockResolvedValue({
        kind: 'redirect-to-context-selection',
        reason: 'invalid-context',
      });
      const submitted = form({
        idempotencyKey: KEY,
        membershipId: MEMBERSHIP,
        reason: 'Duplicate invitation',
      });
      await expect(actions.rejectUser(null, submitted)).rejects.toThrow(
        'NEXT_REDIRECT:/select-context',
      );
      expect(getMembership).not.toHaveBeenCalled();
      expect(apiPost).not.toHaveBeenCalled();
    });

    it('refuses a submit after an organisation switch, before any read', async () => {
      getCurrentContextProfile.mockResolvedValue({
        ...resolved(),
        context: { organization: { id: OTHER_ORGANISATION }, branch: null },
      });
      await expect(
        actions.rejectUser(null, membershipForm({ reason: 'Duplicate invitation' })),
      ).resolves.toMatchObject({ ok: false, code: 'context_changed' });
      expect(getMembership).not.toHaveBeenCalled();
      expect(apiPost).not.toHaveBeenCalled();
    });

    it('refuses a malformed membership id with no read', async () => {
      const result = await actions.rejectUser(
        null,
        membershipForm({
          membershipId: `${MEMBERSHIP}/../activate`,
          reason: 'Duplicate invitation',
        }),
      );
      expect(result).toMatchObject({ ok: false, code: 'validation_failed' });
      expect(getMembership).not.toHaveBeenCalled();
      expect(apiPost).not.toHaveBeenCalled();
    });

    it.each([
      ['awaiting', 'ACTIVE'],
      ['blocked', 'LOCKED'],
    ])(
      'revokes a membership %s with the trimmed reason and the form key',
      async (_case, userStatus) => {
        pending('PENDING_APPROVAL', userStatus);
        await expect(
          actions.rejectUser(null, membershipForm({ reason: '  Duplicate invitation  ' })),
        ).resolves.toEqual({ ok: true });
        expect(apiPost).toHaveBeenCalledExactlyOnceWith(
          `/api/v1/tenant/memberships/${MEMBERSHIP}/revoke`,
          { reason: 'Duplicate invitation' },
          KEY,
        );
      },
    );

    // Codex P2 on #124: a re-invited member (ADR 0037) waits behind PROVISIONING_IDP with
    // AWAITING_APPROVAL, and the approval page offers Reject & revoke: the guard agrees.
    it('revokes a re-invited member awaiting approval', async () => {
      pending('PENDING_APPROVAL', 'PROVISIONING_IDP', 'AWAITING_APPROVAL');
      await expect(
        actions.rejectUser(null, membershipForm({ reason: 'Duplicate invitation' })),
      ).resolves.toEqual({ ok: true });
      expect(apiPost).toHaveBeenCalledExactlyOnceWith(
        `/api/v1/tenant/memberships/${MEMBERSHIP}/revoke`,
        { reason: 'Duplicate invitation' },
        KEY,
      );
    });

    it.each([
      ['provisioning', 'PENDING_APPROVAL', 'PROVISIONING_IDP', null],
      ['provisioning (in progress)', 'PENDING_APPROVAL', 'PROVISIONING_IDP', 'IN_PROGRESS'],
      ['provisioning (failed)', 'PENDING_APPROVAL', 'PROVISIONING_IDP', 'FAILED'],
      ['approved meanwhile', 'ACTIVE', 'ACTIVE', null],
    ])(
      'never revokes a membership %s (refused before any write)',
      async (_case, membership, user, invitation) => {
        pending(membership, user, invitation);
        await expect(
          actions.rejectUser(null, membershipForm({ reason: 'Duplicate invitation' })),
        ).resolves.toMatchObject({
          ok: false,
          code: 'approval_changed',
          formError: APPROVAL_CHANGED,
        });
        expect(apiPost).not.toHaveBeenCalled();
      },
    );

    it('lets a revoked membership through, so a same-key retry replays its success', async () => {
      pending('REVOKED', 'ACTIVE');
      await expect(
        actions.rejectUser(null, membershipForm({ reason: 'Duplicate invitation' })),
      ).resolves.toEqual({ ok: true });
      expect(apiPost).toHaveBeenCalledExactlyOnceWith(
        `/api/v1/tenant/memberships/${MEMBERSHIP}/revoke`,
        { reason: 'Duplicate invitation' },
        KEY,
      );
    });

    it('refuses a reason under 3 characters after trimming, before any read', async () => {
      const result = await actions.rejectUser(null, membershipForm({ reason: '  ab ' }));
      expect(result).toMatchObject({ ok: false, code: 'validation_failed' });
      expect(result.ok ? null : result.fieldErrors.reason).toBe(
        'Give a reason of at least 3 characters.',
      );
      expect(getMembership).not.toHaveBeenCalled();
    });

    it('explains a 409 as already revoked, keeping the reference (BG-07)', async () => {
      apiPost.mockRejectedValueOnce(
        new BackendApiError(409, { code: 'conflict', requestId: 'req-4' }),
      );
      await expect(
        actions.rejectUser(null, membershipForm({ reason: 'Duplicate invitation' })),
      ).resolves.toMatchObject({ ok: false, formError: REVOKE_CONFLICT, requestId: 'req-4' });
    });
  });

  describe.each(['approveUser', 'rejectUser'] as const)('%s when a guard read fails', (name) => {
    const submit = () => actions[name](null, membershipForm({ reason: 'Duplicate invitation' }));

    it.each([
      ['the membership', getMembership],
      ['the user', getUser],
    ])('redirects a lost session reading %s, before any write', async (_read, read) => {
      read.mockRejectedValue(new BackendApiError(401));
      await expect(submit()).rejects.toThrow('NEXT_REDIRECT:/login?reason=session_expired');
      expect(apiPost).not.toHaveBeenCalled();
    });

    it('fails closed with the reference when the membership read fails', async () => {
      getMembership.mockRejectedValue(new BackendApiError(503, { requestId: 'req-read' }));
      await expect(submit()).resolves.toMatchObject({ ok: false, requestId: 'req-read' });
      expect(apiPost).not.toHaveBeenCalled();
    });
  });
});
