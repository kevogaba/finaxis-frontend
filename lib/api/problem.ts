import 'server-only';
import { ZodError } from 'zod';
import { BackendApiError } from '@/auth/backend-api';

export interface ProblemView {
  title: string;
  message: string;
  code: string | null;
  requestId: string | null;
  /** The part of the request a refusal names, such as `identifiers[1]`. */
  field?: string;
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

/** The journal act refused over the actor's authority limit. Names no amount (ADR 0060 W5). */
export const AUTHORITY_LIMIT_EXCEEDED_MESSAGE = 'This amount is above your authority limit.';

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
    title: 'Already awaiting approval',
    message: 'A request is already awaiting approval. Wait for its decision.',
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
  // Regulatory bindings (#513, ADR 0060 W3): each named refusal of a request or a decision.
  'regulatory.binding_tenant_not_found': {
    title: 'Institution not found',
    message: 'This institution no longer exists. Go back to the institutions list.',
  },
  'regulatory.binding_not_found': {
    title: 'Binding not found',
    message: 'This binding no longer exists. Refresh to see the history.',
  },
  'regulatory.binding_platform_organisation': {
    title: 'Not an institution',
    message: 'The platform itself cannot take a regulatory pack.',
  },
  'regulatory.binding_system_actor': {
    title: 'Not allowed',
    message: 'A system account cannot change a regulatory pack. Sign in as a person.',
  },
  'regulatory.binding_pack_unchanged': {
    title: 'Same pack',
    message: 'The institution already uses this pack. Choose a different one.',
  },
  'regulatory.binding_effective_from_required': {
    title: 'Start date needed',
    message: 'A change to the pack needs a start date after the business date.',
  },
  'regulatory.binding_effective_from_not_allowed': {
    title: 'No start date',
    message:
      'An institution without a pack takes its first pack from its business date. Remove the start date.',
  },
  'regulatory.binding_effective_from_not_future': {
    title: 'Start date too early',
    message: "The start must fall after the institution's business date.",
  },
  'regulatory.binding_starts_before_predecessor': {
    title: 'Start date too early',
    message: 'The start must fall after the pack it replaces has started.',
  },
  'regulatory.binding_dates_overlap': {
    title: 'Dates overlap',
    message: 'The dates overlap a pack already in force. Choose a later start.',
  },
  'regulatory.binding_transition_not_allowed': {
    title: 'Already decided',
    message: 'This binding has already been decided. Refresh to see its status.',
  },
  'regulatory.binding_reason_invalid': {
    title: 'Reason needed',
    message: 'Give a reason of 1 to 500 characters.',
  },
  // Pack versions (#513, ADR 0060 W1): each named refusal of a version act.
  'regulatory.pack_not_found': {
    title: 'Pack not found',
    message: 'This regulatory pack no longer exists. Go back to the pack list.',
  },
  'regulatory.pack_version_not_found': {
    title: 'Version not found',
    message: 'This version no longer exists. Refresh to see the pack.',
  },
  'regulatory.pack_retired': {
    title: 'Pack retired',
    message:
      'The pack is retired, so this version cannot be proposed, amended, submitted or approved.',
  },
  'regulatory.pack_version_transition_not_allowed': {
    title: 'Already changed',
    message: 'This version has already changed status. Refresh to see its status.',
  },
  'regulatory.pack_version_stale': {
    title: 'Changed elsewhere',
    message: 'This version changed while you were deciding. Refresh and check it again.',
  },
  'regulatory.pack_version_in_preparation': {
    title: 'Version in preparation',
    message: 'A version of this pack is already being prepared. Finish or withdraw it first.',
  },
  'regulatory.pack_version_number_taken': {
    title: 'Number taken',
    message: 'Another version of this pack was proposed at the same time. Refresh and try again.',
  },
  'regulatory.pack_version_dates_overlap': {
    title: 'Dates overlap',
    message: 'The dates overlap a version already in force. Choose a later start.',
  },
  'regulatory.pack_version_not_contiguous': {
    title: 'Gap in the pack dates',
    message: 'The version it replaces ended too early for this start. Refresh and check the pack.',
  },
  'regulatory.pack_version_content_mismatch': {
    title: 'Content changed',
    message:
      'The parameters changed after this version was submitted. Return it to its author first, so they can submit it again.',
  },
  'regulatory.pack_version_starts_before_predecessor': {
    title: 'Start date too early',
    message: 'The start must fall after the version it replaces has started.',
  },
  'regulatory.pack_version_effective_from_not_future': {
    title: 'Start date too early',
    message: 'The start must fall after today, and after the pack’s latest approved version.',
  },
  'regulatory.pack_version_too_many_parameters': {
    title: 'Too many parameters',
    message: 'A version holds at most 100 parameters. Remove some and try again.',
  },
  'regulatory.pack_version_change_summary_invalid': {
    title: 'Summary needed',
    message: 'Describe what the version changes, in up to 2000 characters.',
  },
  'regulatory.pack_version_reason_required': {
    title: 'Reason needed',
    message: 'Give a reason of 1 to 500 characters.',
  },
  'regulatory.pack_version_reason_too_long': {
    title: 'Reason too long',
    message: 'Keep the reason to 500 characters or fewer.',
  },
  'regulatory.pack_version_system_actor': {
    title: 'Not allowed',
    message: 'A system account cannot propose or decide a pack version. Sign in as a person.',
  },
  'regulatory.pack_version_not_author': {
    title: 'Only the author can change it',
    message: 'Only the person who proposed this version can change it.',
  },
  'regulatory.pack_version_checker_is_author': {
    title: 'Someone else must decide',
    message: 'You proposed this version, so someone else must decide it.',
  },
  'regulatory.pack_version_checker_is_submitter': {
    title: 'Someone else must decide',
    message: 'You submitted this version, so someone else must decide it.',
  },
  'regulatory.parameter_key_unknown': {
    title: 'Unknown parameter',
    message: 'A parameter key is not in the pack catalogue. Check the keys and try again.',
  },
  'regulatory.parameter_value_invalid': {
    title: 'Value not accepted',
    message: 'A parameter value does not fit its type. Check the values and try again.',
  },
  'regulatory.parameter_value_type_mismatch': {
    title: 'Type not accepted',
    message:
      'A parameter is stored with a type other than the catalogue gives its key. Choose the type the catalogue gives it.',
  },
  'regulatory.parameter_required_missing': {
    title: 'Parameter missing',
    message: 'A parameter that every licence class requires is missing. Add it, then try again.',
  },
  'regulatory.parameter_citation_missing': {
    title: 'Citation missing',
    message: 'Each parameter needs a source citation. Give one and try again.',
  },
  'regulatory.parameter_citation_too_long': {
    title: 'Citation too long',
    message: 'A source citation is longer than the platform accepts. Shorten it and try again.',
  },
  'regulatory.parameter_citation_form_not_allowed': {
    title: 'Citation not accepted',
    message:
      'This citation form is not allowed for this parameter. Cite the instrument that sets the value.',
  },
  'regulatory.parameter_key_duplicate': {
    title: 'Duplicate key',
    message: 'Two parameters share a key. Keys must be unique within a version.',
  },
  'regulatory.parameters_inconsistent': {
    title: 'Parameters do not agree',
    message:
      'The parameters contradict each other. Check the values that depend on one another and try again.',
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
  'lifecycle.maker_checker_switch_already_off': {
    title: 'Already off',
    message: 'This check is already off. Close this and reload the page.',
  },
  'lifecycle.maker_checker_switch_request_pending': {
    title: 'Already asked',
    message:
      'Somebody already asked to turn this check off, and it waits for a second person. Close this and reload the page.',
  },
  'lifecycle.maker_checker_switch_request_not_pending': {
    title: 'Already decided',
    message: 'This request was already decided or withdrawn. Close this and reload the page.',
  },
  'lifecycle.maker_checker_switch_request_stale': {
    title: 'Ask again',
    message:
      'Whoever asked may no longer turn checks off, so this can’t be approved. Reject it, and have it asked for again.',
  },
  'lifecycle.maker_checker_switch_self_decision': {
    title: CHECKER,
    message: 'You asked for this, so somebody else has to decide.',
  },
  'lifecycle.maker_checker_switch_not_requester': {
    title: 'Not your request',
    message: 'Only the person who asked can withdraw this.',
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
  // Platform #582: what the end of a day depends on.
  'lifecycle.end_of_day_blocked': {
    title: "The day can't end yet",
    message:
      'Some checks still fail. Reload the page to see what is left to do, or ask to end the day anyway.',
  },
  'lifecycle.end_of_day_operator_authorised': {
    title: 'Someone else must end the day',
    message: 'You approved ending this day with things unfinished, so a colleague has to end it.',
  },
  'lifecycle.end_of_day_nothing_to_override': {
    title: 'The day may end',
    message: 'Nothing holds this day open any more. Reload the page and end it.',
  },
  'lifecycle.end_of_day_override_open': {
    title: 'Already asked',
    message: 'Someone already asked to end this day. Reload the page to see the request.',
  },
  'lifecycle.end_of_day_override_not_pending': {
    title: 'Already decided',
    message: 'This request was already decided or withdrawn. Reload the page.',
  },
  'lifecycle.end_of_day_override_stale': {
    title: 'The day has moved on',
    message: 'This is no longer the open business date, so nothing was changed. Reload the page.',
  },
  'lifecycle.end_of_day_override_self_decision': {
    title: 'Someone else must decide',
    message: 'You asked for this, so a colleague must decide it.',
  },
  'lifecycle.end_of_day_override_not_requester': {
    title: 'Not your request',
    message: 'Only the person who asked can withdraw this.',
  },
  // Platform #505: an institution's data key. A refusal names no key, tenant or reference, so the copy
  // says what to do and never echoes the backend's detail.
  'data_keys.no_active_key': {
    title: 'No active key',
    message:
      'The key was changed by someone else, or there is no active key. Refresh before trying again.',
  },
  'data_keys.tenant_not_eligible': {
    title: 'Not in a status that holds data',
    message: "The institution's status holds no live data, so its key cannot change.",
  },
  'data_keys.unavailable': {
    title: 'Key unavailable — try again',
    message:
      'The key could not be used just now. Try again in a moment. If it keeps failing, the platform team must check the key configuration.',
  },
  'data_keys.version_not_found': {
    title: 'No such version',
    message: 'This key version no longer exists. Refresh to see the current versions.',
  },
  'data_keys.version_not_retired': {
    title: 'Not a retired version',
    message:
      'Only a retired version that has not been destroyed can be destroyed. Refresh to see its status.',
  },
  'data_keys.ciphertext_remains': {
    title: 'Still in use',
    message:
      'Some items are still encrypted under this version, so it was not destroyed. They are re-encrypted in the background. Try again later.',
  },
  'data_keys.reason_required': {
    title: 'Reason needed',
    message: 'Give a reason.',
  },
  'data_keys.reason_too_long': {
    title: 'Reason too long',
    message: 'Keep the reason to 500 characters or fewer.',
  },
  'lifecycle.platform_organisation_protected': {
    title: 'Not an institution',
    message: 'This action applies only to an institution.',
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
  // Business calendar (#507, platform V62): each named refusal of a closure's proposal or decision.
  // The copy names no date, reason or branch (the backend's detail is never shown).
  'lifecycle.business_calendar_closure_pending_exists': {
    title: 'Already proposed',
    message:
      'A closure for this scope and date is already waiting for a decision. Decide or withdraw it first.',
  },
  'lifecycle.business_calendar_closure_already_approved': {
    title: 'Already closed',
    message: 'An approved closure already covers this scope and date.',
  },
  'lifecycle.business_calendar_closure_not_pending': {
    title: 'No longer pending',
    message: 'This closure is no longer pending. Refresh to see its status.',
  },
  'lifecycle.business_calendar_closure_not_approved': {
    title: 'Not approved',
    message: 'Only an approved closure can be cancelled. Refresh to see its status.',
  },
  'lifecycle.business_calendar_closure_self_decision': {
    title: CHECKER,
    message: 'You proposed this closure, so someone else must decide it.',
  },
  'lifecycle.business_calendar_closure_not_proposer': {
    title: 'Only the proposer can withdraw',
    message: 'Only the person who proposed this closure can withdraw it.',
  },
  'lifecycle.business_calendar_closure_date_not_future': {
    title: 'Date already reached',
    message:
      "The closure must fall after the business date, so this day can't be closed now. Choose a later date.",
  },
  'lifecycle.market_holiday_market_invalid': {
    title: 'Market not recognised',
    message: 'Choose a market from the list of countries.',
  },
  'lifecycle.market_holiday_text_invalid': {
    title: 'Text not accepted',
    message: 'The holiday needs a name and a source citation of the permitted length.',
  },
  'lifecycle.market_holiday_date_not_future': {
    title: 'Date too soon',
    message:
      "This date is too soon. A holiday must fall at least two days ahead (UTC), and after every institution's business date in this market.",
  },
  'lifecycle.market_holiday_exists': {
    title: 'Holiday already listed',
    message: 'An active holiday already exists for this market on this date.',
  },
  'lifecycle.market_holiday_not_active': {
    title: 'Holiday not active',
    message: 'Only an active holiday can be renamed or cancelled.',
  },
  'lifecycle.business_calendar_business_date_missing': {
    title: 'No business date',
    message:
      "This institution has no business date yet, so a closure can't be judged. Ask an administrator.",
  },
  'lifecycle.business_calendar_reason_required': {
    title: 'Give a reason',
    message: 'Give a reason for this decision.',
  },
  'lifecycle.business_calendar_reason_too_long': {
    title: 'Reason too long',
    message: 'Keep the reason under 500 characters.',
  },
  'lifecycle.business_calendar_date_out_of_range': {
    title: 'Check the date',
    message: 'The date must fall in a year from 1 to 9999.',
  },
  // Authority limits (#508, platform V63): each named refusal of a propose, a decision or a
  // withdrawal. The copy names no amount, limit, currency or reason text (the backend's detail is
  // never shown).
  'iam.authority_limit_platform_organisation': {
    title: WRONG_WORKSPACE,
    message:
      'Authority limits are set for an institution, not the platform. Switch to an institution to set one.',
  },
  'iam.authority_limit_subject_invalid': {
    title: 'Check the details',
    message: 'Choose the role or person this limit is for.',
  },
  'iam.authority_limit_role_archived': {
    title: 'Role archived',
    message: "This role is archived, so it can't take a limit. Choose another role.",
  },
  'iam.authority_limit_user_not_member': {
    title: 'Not a member',
    message: 'This person is no longer a member of this institution. Choose another person.',
  },
  'iam.authority_limit_currency_not_functional': {
    title: 'Check the details',
    message: "Limits are set in this institution's currency. Refresh the page and try again.",
  },
  'iam.authority_limit_amount_invalid': {
    title: 'Check the details',
    message:
      'Enter an amount of zero or more, with up to 17 digits before the point and 6 after it.',
  },
  'iam.authority_limit_window_invalid': {
    title: 'Check the details',
    message: "The end date can't be before the start date.",
  },
  'iam.authority_limit_effective_from_past': {
    title: 'Check the details',
    message: "The start date can't be before today's business date.",
  },
  'iam.authority_limit_starts_before_predecessor': {
    title: 'Check the details',
    message:
      'The start must be later than the start of the limit it replaces. Choose a later date.',
  },
  'iam.authority_limit_reason_required': {
    title: 'Give a reason',
    message: 'Give a reason for this decision.',
  },
  'iam.authority_limit_reason_too_long': {
    title: 'Reason too long',
    message: 'Keep the reason under 500 characters.',
  },
  'iam.authority_limit_pending_exists': {
    title: 'Already pending',
    message:
      'A pending limit already exists for this subject, act and currency. Decide or withdraw it first.',
  },
  'iam.authority_limit_not_pending': {
    title: 'No longer pending',
    message: 'This limit is no longer pending. Refresh to see its status.',
  },
  'iam.authority_limit_business_date_missing': {
    title: 'No business date',
    message:
      "This institution has no business date yet, so a limit can't be judged. Ask an administrator.",
  },
  'iam.authority_limit_self_decision': {
    title: CHECKER,
    message: 'You proposed this limit, so someone else must decide it.',
  },
  'iam.authority_limit_not_proposer': {
    title: 'Only the proposer can withdraw',
    message: 'Only the person who proposed this limit can withdraw it.',
  },
  // By-laws (#534, ADR 0062 D6): each named refusal of a proposal, a decision or a withdrawal.
  // An older platform doesn't know the newest by-law, the fee for a returned cheque (#580).
  'member.bylaw_parameter_unknown': {
    title: 'Check the details',
    message:
      "One of these by-laws isn't supported yet. Leave the fee for a cheque that bounces empty and try again.",
  },
  'member.bylaw_parameter_duplicate': {
    title: 'Check the details',
    message: 'This form is out of date. Refresh the page and try again.',
  },
  'member.bylaw_parameter_required': {
    title: 'Check the details',
    message: 'By-laws are proposed whole. Fill in every value and try again.',
  },
  'member.bylaw_value_invalid': {
    title: 'Check the details',
    message:
      'A value is outside what the by-laws allow. Check the amounts, the times and the choices.',
  },
  'member.bylaw_beyond_legal_limit': {
    title: 'Beyond the law',
    message:
      "The exit notice is longer, or the dormancy shorter, than the law allows on the start date. Your market's regulatory profile states the limits.",
  },
  'member.bylaw_currency_not_functional': {
    title: 'Check the details',
    message:
      "The entrance fee is set in this institution's currency. Refresh the page and try again.",
  },
  'member.bylaw_date_invalid': {
    title: 'Check the details',
    message: 'The start date must fall in a year from 1 to 9999.',
  },
  'member.bylaw_effective_from_past': {
    title: 'Check the details',
    message:
      "The start date can't be before the business date. Propose the by-laws with a later date.",
  },
  'member.bylaw_effective_from_too_far': {
    title: 'Check the details',
    message:
      "The start date can't be more than one year after the business date. Choose an earlier date.",
  },
  'member.bylaw_starts_before_predecessor': {
    title: 'Check the details',
    message: 'The start must be later than the start of the approved version. Choose a later date.',
  },
  'member.bylaw_reason_required': {
    title: 'Give a reason',
    message: 'Give a reason for this decision.',
  },
  'member.bylaw_reason_too_long': {
    title: 'Reason too long',
    message: 'Keep the reason under 500 characters.',
  },
  'member.bylaw_pending_exists': {
    title: 'Already pending',
    message: 'By-laws are already waiting for a decision. Decide or withdraw them first.',
  },
  'member.bylaw_version_conflict': {
    title: 'Someone else just proposed',
    message: 'Other by-laws were proposed at the same moment. Refresh to see them, then try again.',
  },
  'member.bylaw_not_pending': {
    title: 'No longer pending',
    message: 'These by-laws are no longer pending. Refresh to see their status.',
  },
  'member.bylaw_self_decision': {
    title: CHECKER,
    message: 'You proposed these by-laws, so someone else must decide them.',
  },
  'member.bylaw_not_proposer': {
    title: 'Only the proposer can withdraw',
    message: 'Only the person who proposed these by-laws can withdraw them.',
  },
  'member.business_date_missing': {
    title: 'No business date',
    message:
      "This institution has no business date yet, so a start date can't be judged. Ask an administrator.",
  },
  // The journal act over the actor's limit (ADR 0060 W5): approving a manual journal and reversing
  // a journal. The journal actions name it too, so the copy lives here once.
  'accounting.authority_limit_exceeded': {
    title: 'Above your limit',
    message: AUTHORITY_LIMIT_EXCEEDED_MESSAGE,
  },
  // Something the platform needs is down (a 503 with `Retry-After`).
  service_unavailable: {
    title: 'Temporarily unavailable',
    message: 'The platform is temporarily unavailable. Try again in a moment.',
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
    return {
      ...known,
      code: error.code,
      requestId: error.requestId,
      ...(error.field === null ? {} : { field: error.field }),
    };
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
