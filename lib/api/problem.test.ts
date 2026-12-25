import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';
import { describeProblem } from './problem';

describe('describeProblem', () => {
  it.each([
    [403, 'Access denied'],
    [404, 'Not found'],
    [409, 'This changed'],
    [422, 'Check the details'],
    [429, 'Too many requests'],
    [500, 'Something went wrong'],
    [502, 'Something went wrong'],
  ])('maps HTTP %i to a safe title', (status, title) => {
    // 500/502 with no requestId now log a generated support reference (below) — quiet it here so
    // this table stays about title mapping only.
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(describeProblem(new BackendApiError(status)).title).toBe(title);
    consoleError.mockRestore();
  });

  it('passes on the field a refusal names, when it names one', () => {
    expect(
      describeProblem(new BackendApiError(422, { code: 'x', field: 'identifiers[1]' })),
    ).toHaveProperty('field', 'identifiers[1]');
    expect(describeProblem(new BackendApiError(422, { code: 'x' }))).not.toHaveProperty('field');
  });

  it('says the platform is temporarily unavailable, keeping the reference', () => {
    expect(
      describeProblem(
        new BackendApiError(503, { requestId: 'req-3', code: 'service_unavailable' }),
      ),
    ).toMatchObject({ title: 'Temporarily unavailable', requestId: 'req-3' });
  });

  it('keeps the backend request id as a support reference', () => {
    const view = describeProblem(
      new BackendApiError(500, { requestId: 'req-9', code: 'internal_error' }),
    );
    expect(view).toMatchObject({ requestId: 'req-9', code: 'internal_error' });
  });

  it('mints and logs a support reference for a 5xx with no backend request id', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const view = describeProblem(new BackendApiError(502));

    expect(view).toMatchObject({ title: 'Something went wrong', requestId: expect.any(String) });
    expect(view.requestId).not.toBeNull();
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining(String(view.requestId)));
    expect(consoleError).toHaveBeenCalledWith(expect.stringContaining('502'));

    consoleError.mockRestore();
  });

  it('does not mint a reference for a 4xx with no backend request id', () => {
    expect(describeProblem(new BackendApiError(404)).requestId).toBeNull();
  });

  it('explains a response that no longer matches the contract (schema drift) with a support reference, logging only paths and codes', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const result = z
      .object({ id: z.string(), secret: z.string() })
      .safeParse({ id: 42, secret: 'super-secret-token' });
    if (result.success) throw new Error('expected a parse failure');

    expect(describeProblem(result.error)).toMatchObject({
      title: 'Something went wrong',
      message: expect.stringMatching(/couldn.t read/i),
      requestId: expect.any(String),
    });
    expect(consoleError).toHaveBeenCalled();
    // Pins the "never the values" half of the rule: the logged payload names the failing path and
    // zod issue code only. `id`'s bad value (42) and the sibling `secret` never appear in it.
    const logged = consoleError.mock.calls[0]?.[1];
    expect(JSON.stringify(logged)).not.toContain('super-secret-token');
    expect(JSON.stringify(logged)).not.toContain('42');
    expect(logged).toEqual([{ path: ['id'], code: expect.any(String) }]);

    consoleError.mockRestore();
  });

  describe('code-specific problems', () => {
    it.each([
      ['lifecycle.business_date_lock_timeout', 'Busy — try again'],
      ['idempotency_key_reused', 'Already submitted'],
      ['idempotency_request_in_progress', 'Still processing'],
    ])('gives %s its own message', (code, title) => {
      expect(describeProblem(new BackendApiError(409, { code })).title).toBe(title);
    });

    // The platform's named refusals (BG-08 item 3, BG-30, BG-35): each explained by its code,
    // never by the backend's detail, and the request id kept as the support reference.
    it.each([
      [
        403,
        'lifecycle.approver_is_membership_maker',
        'Someone else must approve',
        'You invited this person, so someone else must approve them.',
      ],
      [
        403,
        'lifecycle.approver_is_membership_beneficiary',
        'Someone else must decide',
        "You can't approve your own membership.",
      ],
      [
        403,
        'lifecycle.approver_is_branch_maker',
        'Someone else must decide',
        'You drafted or submitted this branch, so someone else must activate it.',
      ],
      [
        403,
        'lifecycle.approver_is_branch_modifier',
        'Someone else must decide',
        'You edited this branch, so someone else must activate it.',
      ],
      [
        403,
        'lifecycle.approver_is_tenant_maker',
        'Someone else must decide',
        'You requested or submitted this institution, so another platform administrator must decide it.',
      ],
      [
        403,
        'lifecycle.approver_is_tenant_modifier',
        'Someone else must decide',
        'You amended this draft, so another platform administrator must decide it.',
      ],
      [
        403,
        'lifecycle.approver_is_initial_administrator',
        'Someone else must decide',
        "You're named as this institution's first administrator, so you can't approve it.",
      ],
      [
        409,
        'lifecycle.platform_checker_closed',
        'Someone else must decide',
        'This institution now has its own approvers. The platform can no longer approve here.',
      ],
      [
        403,
        'lifecycle.self_membership_change',
        'Not allowed on your own access',
        "You can't suspend or revoke your own membership.",
      ],
      [
        403,
        'lifecycle.self_account_change',
        'Not allowed on your own access',
        "You can't suspend or deactivate your own account.",
      ],
      [
        403,
        'platform_context_required',
        'Wrong workspace',
        'This page belongs to the platform workspace. Switch workspace to open it.',
      ],
      [
        403,
        'tenant_context_required',
        'Wrong workspace',
        'This page belongs to an institution workspace. Switch workspace to open it.',
      ],
      // BG-11: Resend invitation's two refusals.
      [
        409,
        'lifecycle.invitation_resend_too_soon',
        'Too soon to resend',
        'Their account was set up, or an invitation sent, moments ago. Try again in a few minutes.',
      ],
      [
        409,
        'lifecycle.invitation_resend_not_applicable',
        'Nothing to resend',
        "There's no invitation to resend for this person. Refresh to see where they stand.",
      ],
    ])('explains %i %s by its code', (status, code, title, message) => {
      expect(describeProblem(new BackendApiError(status, { code, requestId: 'req-5' }))).toEqual({
        title,
        message,
        code,
        requestId: 'req-5',
      });
    });

    // Epic #501: the regulatory pack and market refusals on an institution's draft (spec, refusals).
    // Each names its remedy; the draft actions put the message on the field the refusal names.
    it.each([
      [
        422,
        'regulatory.market_not_deployed',
        'Country not served',
        "This deployment doesn't serve that country.",
      ],
      [
        422,
        'regulatory.binding_pack_not_found',
        'Pack no longer available',
        'The pack is no longer available. Choose another.',
      ],
      [
        422,
        'regulatory.binding_pack_retired',
        'Pack no longer available',
        'The pack is no longer available. Choose another.',
      ],
      [
        422,
        'regulatory.binding_market_mismatch',
        'Pack for another country',
        'The pack belongs to another country. Choose one for this country.',
      ],
      [
        403,
        'regulatory.binding_pack_change_not_requester',
        'Someone else must change it',
        'The person who chose the pack has to change it.',
      ],
      [
        409,
        'regulatory.binding_pending_exists',
        'Already awaiting approval',
        'A request is already awaiting approval. Wait for its decision.',
      ],
      [
        409,
        'regulatory.binding_stale',
        'Changed elsewhere',
        'The regulatory pack was changed elsewhere. Refresh and check.',
      ],
      [
        409,
        'regulatory.binding_required',
        'Regulatory pack required',
        "This institution has no regulatory pack. If it's a draft, amend it to add one. If it's waiting for approval, return it for changes so a pack can be added.",
      ],
      [
        403,
        'regulatory.binding_checker_is_requester',
        'Someone else must decide',
        'You chose this regulatory pack, so someone else must decide.',
      ],
      [
        409,
        'regulatory.binding_tenant_not_operating',
        'Not allowed in this status',
        "The institution's status doesn't allow this change.",
      ],
    ])('explains %i %s by its code', (status, code, title, message) => {
      expect(describeProblem(new BackendApiError(status, { code, requestId: 'req-7' }))).toEqual({
        title,
        message,
        code,
        requestId: 'req-7',
      });
    });
  });

  // The by-laws' refusals (`BylawErrors`, platform #534), one entry per code: none falls back to the
  // generic copy, and none shows the platform's detail.
  it.each([
    [422, 'member.bylaw_parameter_unknown'],
    [422, 'member.bylaw_parameter_duplicate'],
    [422, 'member.bylaw_parameter_required'],
    [422, 'member.bylaw_value_invalid'],
    [422, 'member.bylaw_currency_not_functional'],
    [422, 'member.bylaw_date_invalid'],
    [422, 'member.bylaw_effective_from_past'],
    [422, 'member.bylaw_effective_from_too_far'],
    [422, 'member.bylaw_starts_before_predecessor'],
    [422, 'member.bylaw_reason_required'],
    [422, 'member.bylaw_reason_too_long'],
    [409, 'member.bylaw_pending_exists'],
    [409, 'member.bylaw_version_conflict'],
    [409, 'member.bylaw_not_pending'],
    [409, 'member.business_date_missing'],
    [403, 'member.bylaw_self_decision'],
    [403, 'member.bylaw_not_proposer'],
  ])('explains %i %s by its code', (status, code) => {
    const named = describeProblem(new BackendApiError(status, { code, requestId: 'req-8' }));
    const generic = describeProblem(
      new BackendApiError(status, { code: 'member.not_a_code', requestId: 'req-8' }),
    );
    expect(named.code).toBe(code);
    expect(named.message).not.toBe(generic.message);
  });

  it.each([
    [
      403,
      'iam.authority_limit_platform_organisation',
      'Wrong workspace',
      'Authority limits are set for an institution, not the platform. Switch to an institution to set one.',
    ],
    [
      422,
      'iam.authority_limit_subject_invalid',
      'Check the details',
      'Choose the role or person this limit is for.',
    ],
    [
      409,
      'iam.authority_limit_role_archived',
      'Role archived',
      "This role is archived, so it can't take a limit. Choose another role.",
    ],
    [
      422,
      'iam.authority_limit_user_not_member',
      'Not a member',
      'This person is no longer a member of this institution. Choose another person.',
    ],
    [
      422,
      'iam.authority_limit_currency_not_functional',
      'Check the details',
      "Limits are set in this institution's currency. Refresh the page and try again.",
    ],
    [
      422,
      'iam.authority_limit_amount_invalid',
      'Check the details',
      'Enter an amount of zero or more, with up to 17 digits before the point and 6 after it.',
    ],
    [
      422,
      'iam.authority_limit_window_invalid',
      'Check the details',
      "The end date can't be before the start date.",
    ],
    [
      422,
      'iam.authority_limit_effective_from_past',
      'Check the details',
      "The start date can't be before today's business date.",
    ],
    [
      422,
      'iam.authority_limit_starts_before_predecessor',
      'Check the details',
      'The start must be later than the start of the limit it replaces. Choose a later date.',
    ],
    [
      422,
      'iam.authority_limit_reason_required',
      'Give a reason',
      'Give a reason for this decision.',
    ],
    [
      422,
      'iam.authority_limit_reason_too_long',
      'Reason too long',
      'Keep the reason under 500 characters.',
    ],
    [
      409,
      'iam.authority_limit_pending_exists',
      'Already pending',
      'A pending limit already exists for this subject, act and currency. Decide or withdraw it first.',
    ],
    [
      409,
      'iam.authority_limit_not_pending',
      'No longer pending',
      'This limit is no longer pending. Refresh to see its status.',
    ],
    [
      409,
      'iam.authority_limit_business_date_missing',
      'No business date',
      "This institution has no business date yet, so a limit can't be judged. Ask an administrator.",
    ],
    [
      403,
      'iam.authority_limit_self_decision',
      'Someone else must decide',
      'You proposed this limit, so someone else must decide it.',
    ],
    [
      403,
      'iam.authority_limit_not_proposer',
      'Only the proposer can withdraw',
      'Only the person who proposed this limit can withdraw it.',
    ],
    [
      403,
      'accounting.authority_limit_exceeded',
      'Above your limit',
      'This amount is above your authority limit.',
    ],
  ])('explains %i %s by its code', (status, code, title, message) => {
    expect(describeProblem(new BackendApiError(status, { code, requestId: 'req-8' }))).toEqual({
      title,
      message,
      code,
      requestId: 'req-8',
    });
  });

  it('never exposes an arbitrary error message, and still mints a support reference and logs it', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const view = describeProblem(new Error('secret stack detail'));

    expect(view.message).not.toContain('secret');
    expect(view.requestId).toEqual(expect.any(String));
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining(String(view.requestId)),
      expect.anything(),
    );

    consoleError.mockRestore();
  });
});
