import 'server-only';
import { ZodError } from 'zod';
import { BackendApiError } from '@/auth/backend-api';

export interface ProblemView {
  title: string;
  message: string;
  code: string | null;
  requestId: string | null;
}

const BY_STATUS: Record<number, Pick<ProblemView, 'title' | 'message'>> = {
  400: {
    title: 'Check the details',
    message: "Some details weren't accepted. Review them and try again.",
  },
  403: {
    title: 'Access denied',
    message:
      "You don't have permission for this in your current context. Ask an administrator if you need access.",
  },
  404: {
    title: 'Not found',
    message: "This record doesn't exist or isn't available in your current context.",
  },
  409: {
    title: 'This changed',
    message: "The record changed or is in a state that doesn't allow this. Refresh and try again.",
  },
  422: {
    title: 'Check the details',
    message: "Some details weren't accepted. Review them and try again.",
  },
  429: { title: 'Too many requests', message: 'Please wait a moment and try again.' },
};

const GENERIC = {
  title: 'Something went wrong',
  message: "The platform didn't respond as expected. Try again in a moment.",
};

const CHECKER = 'Someone else must decide';
const OWN_ACCESS = 'Not allowed on your own access';
const WRONG_WORKSPACE = 'Wrong workspace';

/**
 * The regulatory pack and market refusals (epic #501, spec "Refusals"). Exported so the draft
 * actions name the field a refusal belongs to with the same text the form shows.
 */
export const REGULATORY_REFUSALS = {
  'regulatory.market_not_deployed': {
    title: 'Country not served',
    message: "This deployment doesn't serve that country.",
  },
  'regulatory.binding_pack_not_found': {
    title: 'Pack no longer available',
    message: 'The pack is no longer available. Choose another.',
  },
  'regulatory.binding_pack_retired': {
    title: 'Pack no longer available',
    message: 'The pack is no longer available. Choose another.',
  },
  'regulatory.binding_market_mismatch': {
    title: 'Pack for another country',
    message: 'The pack belongs to another country. Choose one for this country.',
  },
  'regulatory.binding_pack_change_not_requester': {
    title: 'Someone else must change it',
    message: 'The person who chose the pack has to change it.',
  },
  'regulatory.binding_pending_exists': {
    title: 'Changed elsewhere',
    message: 'The regulatory pack was changed elsewhere. Refresh and check.',
  },
  'regulatory.binding_stale': {
    title: 'Changed elsewhere',
    message: 'The regulatory pack was changed elsewhere. Refresh and check.',
  },
  'regulatory.binding_required': {
    title: 'Regulatory pack required',
    message:
      "This institution has no regulatory pack. If it's a draft, amend it to add one. If it's waiting for approval, return it for changes so a pack can be added.",
  },
  'regulatory.binding_checker_is_requester': {
    title: 'Someone else must decide',
    message: 'You chose this regulatory pack, so someone else must decide.',
  },
  'regulatory.binding_tenant_not_operating': {
    title: 'Not allowed in this status',
    message: "The institution's status doesn't allow this change.",
  },
} as const satisfies Record<string, Pick<ProblemView, 'title' | 'message'>>;

/** Codes whose remedy differs from their status's generic advice (contract §I), including the
 * platform's named refusals: maker-checker (BG-08), your own access (BG-35) and the wrong
 * workspace (BG-30). A missing permission stays `forbidden`, explained by the status. */
const BY_CODE: Record<string, Pick<ProblemView, 'title' | 'message'>> = {
  'lifecycle.approver_is_membership_maker': {
    title: 'Someone else must approve',
    message: 'You invited this person, so someone else must approve them.',
  },
  'lifecycle.approver_is_membership_beneficiary': {
    title: CHECKER,
    message: "You can't approve your own membership.",
  },
  'lifecycle.approver_is_branch_maker': {
    title: CHECKER,
    message: 'You drafted or submitted this branch, so someone else must activate it.',
  },
  'lifecycle.approver_is_branch_modifier': {
    title: CHECKER,
    message: 'You edited this branch, so someone else must activate it.',
  },
  'lifecycle.approver_is_tenant_maker': {
    title: CHECKER,
    message:
      'You requested or submitted this institution, so another platform administrator must decide it.',
  },
  'lifecycle.approver_is_tenant_modifier': {
    title: CHECKER,
    message: 'You amended this draft, so another platform administrator must decide it.',
  },
  'lifecycle.approver_is_initial_administrator': {
    title: CHECKER,
    message: "You're named as this institution's first administrator, so you can't approve it.",
  },
  'lifecycle.platform_checker_closed': {
    title: CHECKER,
    message: 'This institution now has its own approvers. The platform can no longer approve here.',
  },
  'lifecycle.self_membership_change': {
    title: OWN_ACCESS,
    message: "You can't suspend or revoke your own membership.",
  },
  'lifecycle.self_account_change': {
    title: OWN_ACCESS,
    message: "You can't suspend or deactivate your own account.",
  },
  platform_context_required: {
    title: WRONG_WORKSPACE,
    message: 'This page belongs to the platform workspace. Switch workspace to open it.',
  },
  tenant_context_required: {
    title: WRONG_WORKSPACE,
    message: 'This page belongs to an institution workspace. Switch workspace to open it.',
  },
  // BG-11: Resend invitation's refusals. The cooldown (five minutes by default, configurable) runs
  // from the person's newest succeeded dispatch in any institution: provisioning's own success or
  // the last resend. Not applicable most often means a stale page: they have since signed in.
  'lifecycle.invitation_resend_too_soon': {
    title: 'Too soon to resend',
    message:
      'Their account was set up, or an invitation sent, moments ago. Try again in a few minutes.',
  },
  'lifecycle.invitation_resend_not_applicable': {
    title: 'Nothing to resend',
    message: "There's no invitation to resend for this person. Refresh to see where they stand.",
  },
  'lifecycle.business_date_lock_timeout': {
    title: 'Busy — try again',
    message: 'Another business date change is in progress. Try again in a moment.',
  },
  idempotency_request_in_progress: {
    title: 'Still processing',
    message: 'This request is still being processed. Wait a moment, then refresh the page.',
  },
  idempotency_key_reused: {
    title: 'Already submitted',
    message:
      'This request was already submitted with different details. Close this and start again.',
  },
  ...REGULATORY_REFUSALS,
};

/** Safe, user-facing description of any failure; never echoes server or exception messages. */
export function describeProblem(error: unknown): ProblemView {
  if (error instanceof BackendApiError) {
    const known =
      (error.code ? BY_CODE[error.code] : undefined) ?? BY_STATUS[error.status] ?? GENERIC;
    // A 5xx with no backend request id (a network failure, or a backend that didn't send one)
    // otherwise leaves the user with no support reference and the server with no log at all.
    if (error.status >= 500 && error.requestId === null) {
      const requestId = crypto.randomUUID();
      console.error(
        `Backend request failed with no request id (support reference ${requestId}): status ${error.status}`,
      );
      return { ...known, code: error.code, requestId };
    }
    return { ...known, code: error.code, requestId: error.requestId };
  }

  // Non-BackendApiError failures are programming errors, not user-caused ones: 2xx responses have no
  // backend request id, so mint a support reference here instead of losing the failure silently.
  const requestId = crypto.randomUUID();

  if (error instanceof ZodError) {
    // Issue paths and codes only — never the values themselves, which may carry backend data.
    console.error(
      `Unreadable backend response (support reference ${requestId}):`,
      error.issues.map((issue) => ({ path: issue.path, code: issue.code })),
    );
    return {
      title: GENERIC.title,
      message:
        "The platform returned data this page couldn't read. Try again, or report the reference.",
      code: 'contract_mismatch',
      requestId,
    };
  }

  console.error(`Unexpected error (support reference ${requestId}):`, error);
  return { ...GENERIC, code: null, requestId };
}
