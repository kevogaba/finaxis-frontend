import { randomUUID } from 'node:crypto';
import { canSee, requireAuthority, requireContext, requireTenantContext } from '../access.mts';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeKycReview, FakeMember, RunState } from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';
import { businessDateOf } from './fiscal-calendar.mts';
import { requireVerified, reviewProblems } from './member-applications.mts';
import {
  CAPTURE,
  countsForMandate,
  invalidParameter,
  isoOfWire,
  mutableMember,
  recordMemberEvent,
  required,
  requiredSignatories,
  requireView,
  versionOf,
  visibleMember,
} from './members.mts';
import { makerCheckerRequired } from './settings.mts';

/**
 * A member's periodic KYC reviews and their standing (platform #546, `KycReviewController`,
 * `KycReviewQueueController`, `MemberStandingController`), in the platform's order of checks.
 */

const PATH = '/api/v1/members/:member_id/kyc-reviews';
const APPROVE = 'member_change.approve';
const OPEN: readonly FakeKycReview['status'][] = ['DUE', 'PENDING_APPROVAL'];
const REVIEWABLE: readonly FakeMember['status'][] = ['ACTIVE', 'DORMANT', 'SUSPENDED'];
const EVIDENCE = ['ID_SCAN', 'REGISTRATION_CERTIFICATE', 'MANDATE'];

const wireOf = (iso: string) => iso.split('-').reverse().join('-');
const refuse = (status: number, code: string, field?: string | null) =>
  problem(
    status,
    code,
    'Not accepted.',
    field ? [{ field, code, message: 'Not accepted.' }] : undefined,
  );

const reviewsOf = (state: RunState, member: FakeMember) =>
  (state.kycReviews ?? []).filter(({ memberId }) => memberId === member.id);
const openReview = (state: RunState, member: FakeMember) =>
  reviewsOf(state, member).find(({ status }) => OPEN.includes(status));

function list(context: RouteContext): void {
  const { member } = visibleMember(context);
  const page = pageOf(reviewsOf(context.state, member).reverse(), context.query);
  sendNamed(context, {
    ...page,
    items: page.items.map((review) => ({
      id: review.id,
      member_id: review.memberId,
      due_on: wireOf(review.dueOn),
      status: review.status,
      completed_on: review.completedOn ? wireOf(review.completedOn) : null,
      outcome: review.outcome ?? null,
      submitted_by: review.submittedBy ?? null,
      submitted_at: review.submittedAt ?? null,
      decided_by: review.decidedBy ?? null,
      decided_at: review.decidedAt ?? null,
      return_reason: review.returnReason ?? null,
      row_version: review.rowVersion,
    })),
  });
}

/** `KycReviewQueryService.workList`: open reviews only, the earliest due first. */
function queue(context: RouteContext): void {
  const access = requireContext(context);
  const { query, state } = context;
  const asked = query.get('status') ?? '';
  const status = OPEN.find((known) => known === asked);
  if (asked !== '' && status === undefined) throw invalidParameter('status');
  const before = query.get('due_before');
  if (before !== null && !/^\d{2}-\d{2}-\d{4}$/.test(before)) throw invalidParameter('due_before');
  const overdue = query.get('overdue');
  if (overdue !== null && !['true', 'false'].includes(overdue)) throw invalidParameter('overdue');
  const visibility = requireView(access);
  const today = businessDateOf(state, access.organisation.id);
  if (overdue !== null && today === null) throw refuse(409, 'member.business_date_missing');
  const late = (review: FakeKycReview) => today !== null && review.dueOn < today;
  const rows = (state.kycReviews ?? [])
    .flatMap((review) => {
      const member = state.members?.find(({ id }) => id === review.memberId);
      return member?.organisationId === access.organisation.id &&
        canSee(visibility, member.homeBranchId) &&
        (status ? review.status === status : OPEN.includes(review.status)) &&
        (before === null || review.dueOn < isoOfWire(before)) &&
        (overdue === null || late(review) === (overdue === 'true'))
        ? [{ review, member }]
        : [];
    })
    .sort((a, b) => a.review.dueOn.localeCompare(b.review.dueOn));
  const page = pageOf(rows, query);
  sendNamed(context, {
    ...page,
    items: page.items.map(({ review, member }) => ({
      id: review.id,
      member_id: member.id,
      member_number: member.memberNumber,
      display_name: member.displayName,
      due_on: wireOf(review.dueOn),
      overdue: late(review),
      status: review.status,
      submitted_by: review.submittedBy ?? null,
      submitted_at: review.submittedAt ?? null,
      row_version: review.rowVersion,
    })),
  });
}

interface Hand {
  access: AccessContext;
  member: FakeMember;
  review: FakeKycReview;
  body: Record<string, unknown>;
}

/** One act on a review (`KycReviewLock`): the member, the review, then who may do it. */
async function act(
  context: RouteContext,
  asks: { code: string; from: FakeKycReview['status']; keys?: string[]; action: string },
  apply: (hand: Hand) => Partial<FakeKycReview>,
): Promise<void> {
  const { code, from, keys = [], action } = asks;
  const access = requireContext(context);
  requireAuthority(access, [code]);
  for (const name of ['member_id', 'review_id']) {
    if (!UUID_PATTERN.test(context.params[name] ?? '')) throw invalidParameter(name);
  }
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['row_version', ...keys]);
  const rowVersion = versionOf(body);
  if (keys.includes('reason')) required(body.reason, 500);
  requireTenantContext(access);
  sendIdempotent(context, raw, () => {
    const member = mutableMember(context, access, code);
    const review = reviewsOf(context.state, member).find(
      ({ id }) => id === context.params.review_id,
    );
    if (!review) {
      throw problem(404, 'resource_not_found', 'The requested resource was not found.');
    }
    if (review.status !== from) {
      throw refuse(409, `member.kyc_review_not_${from === 'DUE' ? 'due' : 'pending'}`);
    }
    if (review.rowVersion !== rowVersion) throw refuse(409, 'member.kyc_review_stale');
    if (from === 'PENDING_APPROVAL') {
      const own = review.submittedBy === access.membership.userId;
      if (code === CAPTURE && !own) throw refuse(403, 'member.kyc_review_not_submitter');
      const second = makerCheckerRequired(
        context.state,
        access.organisation.id,
        'require_maker_checker_for_kyc_reviews',
      );
      if (code === APPROVE && own && second) {
        throw refuse(403, 'member.kyc_review_checker_is_submitter');
      }
    }
    Object.assign(review, apply({ access, member, review, body }), {
      rowVersion: review.rowVersion + 1,
    });
    recordMemberEvent(context, access, member, action);
    return {
      id: review.id,
      member_id: member.id,
      status: review.status,
      row_version: review.rowVersion,
    };
  });
}

/** `KycReviewRequirements.require`: the business date, once nothing is in the way. */
function requireReviewable(state: RunState, member: FakeMember): string {
  if (!REVIEWABLE.includes(member.status)) throw refuse(409, 'member.kyc_review_not_allowed');
  const waits = state.memberChanges?.some(
    ({ memberId, status }) => memberId === member.id && status === 'PENDING',
  );
  if (waits) throw refuse(409, 'member.change_pending');
  const today = businessDateOf(state, member.organisationId);
  if (today === null) throw refuse(409, 'member.business_date_missing');
  if (!state.memberKyc) throw refuse(409, 'regulatory.parameter_missing');
  const [first] = reviewProblems(state, member, today);
  if (first) throw refuse(422, first.code, first.item);
  return today;
}

/** `KycReviewReadiness`: what the member's open review still needs. */
function readiness(context: RouteContext): void {
  const { member } = visibleMember(context);
  const { state } = context;
  if (!reviewsOf(state, member).some(({ status }) => OPEN.includes(status))) {
    throw problem(404, 'resource_not_found', 'The requested resource was not found.');
  }
  const today = businessDateOf(state, member.organisationId);
  const waits = state.memberChanges?.some(
    ({ memberId, status }) => memberId === member.id && status === 'PENDING',
  );
  const unverified = member.identifiers?.some(
    ({ type, verificationStatus }) =>
      type !== 'PHONE' && type !== 'EMAIL' && verificationStatus !== 'VERIFIED',
  );
  sendNamed(context, {
    requirements: today && state.memberKyc ? reviewProblems(state, member, today) : [],
    blocked_by: [
      ...(REVIEWABLE.includes(member.status) ? [] : ['member.kyc_review_not_allowed']),
      ...(waits ? ['member.change_pending'] : []),
      ...(member.importBatchId && unverified ? ['member.identifier_not_verified'] : []),
      ...(today === null ? ['member.business_date_missing'] : []),
      ...(today !== null && !state.memberKyc ? ['regulatory.parameter_missing'] : []),
    ],
  });
}

const submit = (context: RouteContext) =>
  act(
    context,
    { code: CAPTURE, from: 'DUE', action: 'member.kyc_review_submit' },
    ({ access, member }) => {
      requireReviewable(context.state, member);
      return {
        status: 'PENDING_APPROVAL',
        submittedBy: access.membership.userId,
        submittedAt: new Date().toISOString(),
        returnReason: undefined,
      };
    },
  );

const dueAgain = (returnReason?: string): Partial<FakeKycReview> => ({
  status: 'DUE',
  submittedBy: undefined,
  submittedAt: undefined,
  returnReason,
});

const withdraw = (context: RouteContext) =>
  act(
    context,
    { code: CAPTURE, from: 'PENDING_APPROVAL', action: 'member.kyc_review_withdraw' },
    () => dueAgain(),
  );

const sendBack = (context: RouteContext) =>
  act(
    context,
    {
      code: APPROVE,
      from: 'PENDING_APPROVAL',
      keys: ['reason'],
      action: 'member.kyc_review_return',
    },
    ({ body }) => dueAgain(String(body.reason).trim()),
  );

function monthsAfter(iso: string, months: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
}

const approve = (context: RouteContext) =>
  act(
    context,
    { code: APPROVE, from: 'PENDING_APPROVAL', action: 'member.kyc_review_approve' },
    ({ access, member }) => {
      const { state } = context;
      const today = requireReviewable(state, member);
      // Nobody saw an imported member's documents; an application's numbers were checked.
      if (member.importedBy) requireVerified(member);
      const last = reviewsOf(state, member).findLast(({ status }) => status === 'COMPLETED');
      const changed = state.memberChanges?.some(
        ({ memberId, status, decidedAt }) =>
          memberId === member.id &&
          status === 'APPROVED' &&
          (last?.decidedAt === undefined || (decidedAt ?? '') > last.decidedAt),
      );
      const months = state.memberKyc?.refreshMonths;
      if (months !== undefined) {
        state.kycReviews?.push({
          id: randomUUID(),
          memberId: member.id,
          dueOn: monthsAfter(today, months),
          status: 'DUE',
          rowVersion: 0,
        });
      }
      return {
        status: 'COMPLETED',
        completedOn: today,
        outcome: changed ? 'UPDATED' : 'CONFIRMED',
        decidedBy: access.membership.userId,
        decidedAt: new Date().toISOString(),
      };
    },
  );

/** `MemberStandingReader`: what a product would be told of the member today. */
export function standingOf(
  context: RouteContext,
  { access, member }: ReturnType<typeof visibleMember>,
) {
  const { state } = context;
  const today = businessDateOf(state, access.organisation.id);
  const admitted = ['ACTIVE', 'DORMANT', 'SUSPENDED', 'EXITING', 'EXITED'];
  const status = admitted.find((known) => known === member.status) ?? 'NOT_ADMITTED';
  const dueOn = openReview(state, member)?.dueOn;
  const past = (wire: string | null | undefined) =>
    today !== null && Boolean(wire) && isoOfWire(String(wire)) < today;
  const current =
    today !== null &&
    !(dueOn !== undefined && dueOn < today) &&
    !member.identifiers?.some(({ expiresOn }) => past(expiresOn)) &&
    !member.documents?.some(({ type, expiresOn }) => EVIDENCE.includes(type) && past(expiresOn));
  const needed = requiredSignatories(member);
  const counted = (member.signatories ?? []).filter(({ memberId }) =>
    countsForMandate(state.members?.find(({ id }) => id === memberId)),
  ).length;
  const entity = member.memberType !== 'INDIVIDUAL';
  const satisfied = needed !== undefined && counted >= needed;
  return {
    member_id: member.id,
    status,
    kyc_current: current,
    kyc_due_on: dueOn === undefined ? null : wireOf(dueOn),
    restrictions: [
      ...(status === 'ACTIVE' ? [] : ['NOT_ACTIVE']),
      ...(['DORMANT', 'SUSPENDED', 'EXITING'].includes(status) ? [status] : []),
      ...(current ? [] : ['KYC_EXPIRED']),
      ...(entity && !satisfied ? ['SIGNATORIES_INSUFFICIENT'] : []),
    ],
    mandate: entity
      ? {
          mandate_rule: member.mandateRule ?? null,
          required_signatories: needed ?? null,
          counted_signatories: counted,
          mandate_satisfied: satisfied,
        }
      : null,
  };
}

const standing = (context: RouteContext): void => {
  sendNamed(context, standingOf(context, visibleMember(context)));
};

/** `GuarantorEligibilityService` (#550). No product holds anything against a member yet. */
function guarantorEligibility(context: RouteContext): void {
  const seen = visibleMember(context);
  const reasons = [
    ...standingOf(context, seen).restrictions,
    ...(seen.member.memberType === 'INDIVIDUAL' ? [] : ['NOT_INDIVIDUAL']),
  ];
  sendNamed(context, {
    member_id: seen.member.id,
    eligible: reasons.length === 0,
    reasons,
  });
}

export const memberKycRoutes: Route[] = [
  route('GET', '/api/v1/kyc-reviews', queue),
  route('GET', '/api/v1/members/:member_id/standing', standing),
  route('GET', '/api/v1/members/:member_id/guarantor-eligibility', guarantorEligibility),
  route('GET', PATH, list),
  route('GET', `${PATH}/readiness`, readiness),
  route('POST', `${PATH}/:review_id/submit`, submit),
  route('POST', `${PATH}/:review_id/withdraw`, withdraw),
  route('POST', `${PATH}/:review_id/approve`, approve),
  route('POST', `${PATH}/:review_id/return`, sendBack),
];
