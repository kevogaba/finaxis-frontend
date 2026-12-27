import { randomUUID } from 'node:crypto';
import {
  branchVisibility,
  canSee,
  mutationVisibility,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext, BranchVisibility } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakePayoutAccount } from '../state.mts';
import { makerCheckerRequired } from './settings.mts';
import { audit, pathId, refuse, unseen, writer } from './tills.mts';

/**
 * Where members are paid (platform #572, V116, `MemberPayoutAccountController`). Mirrors the
 * platform's status codes and check order; what it knows only to seal is kept as it was typed.
 */

const OF_MEMBER = '/api/v1/members/:member_id/payout-accounts';
const ONE = `${OF_MEMBER}/:payout_account_id`;
const ALL = '/api/v1/member-payout-accounts';
const VIEW = 'payout.view';
const PROPOSE = 'member_payout_account.propose';
const APPROVE = 'member_payout_account.approve';
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'ENDED'];
const NAME = /^\p{L}[\p{L}\p{M}0-9 .,&'/()-]*$/u;
const CODE = /^[A-Za-z0-9]{1,20}$/;

const wire = (account: FakePayoutAccount) => ({
  id: account.id,
  member_id: account.memberId,
  channel: account.channel,
  account_masked: `****${account.account.slice(-4)}`,
  preferred: account.preferred,
  status: account.status,
  proposed_by: account.proposedBy,
  proposed_at: account.proposedAt,
  decided_by: account.decidedBy,
  decided_at: account.decidedAt,
  decision_reason: account.decisionReason,
  self_approved: account.selfApproved,
  ended_at: account.endedAt,
  row_version: 0,
});

const accountsOf = ({ state, organisation }: AccessContext) =>
  (state.payoutAccounts ??= []).filter(({ organisationId }) => organisationId === organisation.id);

/** The member, as `MemberRegisterLookup` knows them: nobody before their admission. */
function requireMember(access: AccessContext, id: string, visibility: BranchVisibility) {
  const member = access.state.members?.find(
    (one) => one.id === id && one.organisationId === access.organisation.id,
  );
  const admitted = member !== undefined && member.memberNumber !== null;
  if (!admitted || !canSee(visibility, member.homeBranchId)) throw unseen(visibility);
  return member;
}

function pageFor(context: RouteContext, rows: readonly FakePayoutAccount[]): void {
  const newest = [...rows].sort((a, b) => b.proposedAt.localeCompare(a.proposedAt));
  sendJson(context.res, 200, pageOf(newest.map(wire), context.query));
}

function find(access: AccessContext, memberId: string, id: string): FakePayoutAccount {
  const account = accountsOf(access).find((one) => one.id === id && one.memberId === memberId);
  if (!account) throw problem(404, 'resource_not_found', 'Resource not found.');
  return account;
}

const requireStatus = (account: FakePayoutAccount, status: FakePayoutAccount['status']) => {
  if (account.status !== status) {
    throw refuse(409, 'payout_account_wrong_status', `The account is not ${status}.`);
  }
};

async function propose(context: RouteContext): Promise<void> {
  const memberId = pathId(context, 'member_id');
  const body = objectBody(await readBody(context.req), [
    ...['channel', 'holder_name', 'account', 'bank_code', 'branch_code', 'preferred'],
  ]);
  const channel = (['BANK', 'MOBILE_MONEY'] as const).find((value) => value === body.channel);
  if (!channel) throw problem(400, 'invalid_json', 'Malformed request body.');
  const holderName = stringField(body, 'holder_name', { required: true }) ?? '';
  const number = stringField(body, 'account', { required: true }) ?? '';
  const bankCode = stringField(body, 'bank_code', { required: false });
  const branchCode = stringField(body, 'branch_code', { required: false });
  const access = writer(context, PROPOSE);
  sendIdempotent(
    context,
    body,
    () => {
      const member = requireMember(access, memberId, mutationVisibility(access, PROPOSE));
      const bank = channel === 'BANK';
      const fits = bank
        ? /^[A-Za-z0-9][A-Za-z0-9 /-]{2,32}[A-Za-z0-9]$/.test(number) && CODE.test(bankCode ?? '')
        : /^\+[1-9]\d{6,14}$/.test(number) && bankCode === null && branchCode === null;
      if (!NAME.test(holderName) || holderName.length > 100 || !fits) {
        throw refuse(422, 'payout_account_invalid', 'The account is not admissible.');
      }
      if (member.status === 'EXITED') {
        throw refuse(409, 'payout_account_member_not_active', 'The member has left the society.');
      }
      const waits = accountsOf(access).some(
        (one) => one.memberId === memberId && one.channel === channel && one.status === 'PENDING',
      );
      if (waits) {
        throw refuse(409, 'payout_account_already_proposed', 'A proposal already waits.');
      }
      const account: FakePayoutAccount = {
        ...{ id: randomUUID(), organisationId: access.organisation.id, memberId, channel },
        ...{ holderName, account: number, bankCode, branchCode },
        ...{ preferred: body.preferred !== false, status: 'PENDING', selfApproved: false },
        ...{ proposedBy: access.claims.userId, proposedAt: new Date().toISOString() },
        ...{ decidedBy: null, decidedAt: null, decisionReason: null, endedAt: null },
      };
      (access.state.payoutAccounts ??= []).push(account);
      audit(access, 'MEMBER_PAYOUT_ACCOUNT', account.id, PROPOSE);
      return wire(account);
    },
    201,
  );
}

type Act = 'approve' | 'reject' | 'withdraw' | 'end';

/** The account takes the place of the member's one of its channel, and of the one used first. */
function approve(access: AccessContext, account: FakePayoutAccount, at: string): void {
  for (const other of accountsOf(access)) {
    if (other.memberId !== account.memberId || other.status !== 'APPROVED') continue;
    if (other.channel === account.channel) {
      Object.assign(other, { status: 'ENDED', endedAt: at });
    } else if (account.preferred) {
      other.preferred = false;
    }
  }
}

const decide =
  (act: Act) =>
  async (context: RouteContext): Promise<void> => {
    const memberId = pathId(context, 'member_id');
    const id = pathId(context, 'payout_account_id');
    const body = objectBody(await readBody(context.req), act === 'reject' ? ['reason'] : []);
    const code = act === 'withdraw' ? PROPOSE : APPROVE;
    const access = writer(context, code);
    sendIdempotent(context, body, () => {
      requireMember(access, memberId, mutationVisibility(access, code));
      const account = find(access, memberId, id);
      const { userId } = access.claims;
      const at = new Date().toISOString();
      audit(access, 'MEMBER_PAYOUT_ACCOUNT', id, `member_payout_account.${act}`);
      if (act === 'end') {
        requireStatus(account, 'APPROVED');
        Object.assign(account, { status: 'ENDED', endedAt: at });
        return wire(account);
      }
      const reason = act === 'reject' ? stringField(body, 'reason', { required: false }) : null;
      if (act === 'reject' && (reason ?? '').trim() === '') {
        throw refuse(422, 'reason_required', 'A reason is required.');
      }
      requireStatus(account, 'PENDING');
      const own = account.proposedBy === userId;
      if (act === 'withdraw' && !own) {
        throw refuse(403, 'payout_account_not_proposer', 'Only the proposer may withdraw it.');
      }
      const key = 'require_maker_checker_for_member_payout_accounts';
      const needsAnother =
        act === 'reject' || makerCheckerRequired(access.state, access.organisation.id, key);
      if (act !== 'withdraw' && own && needsAnother) {
        throw refuse(403, 'payout_account_self_decision', 'The proposer may not decide on it.');
      }
      if (act === 'approve') approve(access, account, at);
      Object.assign(account, {
        status: { approve: 'APPROVED', reject: 'REJECTED', withdraw: 'WITHDRAWN' }[act],
        ...{ decidedBy: userId, decidedAt: at, decisionReason: reason },
        selfApproved: act === 'approve' && own,
      });
      return { ...wire(account), decision_reason: null };
    });
  };

export const payoutAccountRoutes: Route[] = [
  route('GET', ALL, (context) => {
    const status = context.query.get('status');
    if (status !== null && !STATUSES.includes(status)) {
      throw problem(400, 'invalid_parameter', 'Invalid status.');
    }
    const access = requireContext(context);
    requireTenantContext(access);
    requirePermission(access, VIEW);
    pageFor(
      context,
      accountsOf(access).filter((account) => status === null || account.status === status),
    );
  }),
  route('GET', OF_MEMBER, (context) => {
    const memberId = pathId(context, 'member_id');
    const access = requireContext(context);
    requireTenantContext(access);
    const visibility = branchVisibility(access, VIEW);
    if (visibility !== 'all' && visibility.size === 0) {
      throw problem(403, 'forbidden', `Missing permission: ${VIEW}.`);
    }
    requireMember(access, memberId, visibility);
    pageFor(
      context,
      accountsOf(access).filter((account) => account.memberId === memberId),
    );
  }),
  route('GET', `${ONE}/details`, (context) => {
    const memberId = pathId(context, 'member_id');
    const id = pathId(context, 'payout_account_id');
    const access = requireContext(context);
    requireTenantContext(access);
    requireMember(access, memberId, mutationVisibility(access, APPROVE));
    const account = find(access, memberId, id);
    requireStatus(account, 'PENDING');
    audit(access, 'MEMBER_PAYOUT_ACCOUNT', id, 'member_payout_account.open');
    sendJson(context.res, 200, {
      holder_name: account.holderName,
      account: account.account,
      bank_code: account.bankCode,
      branch_code: account.branchCode,
    });
  }),
  route('POST', OF_MEMBER, propose),
  ...(['approve', 'reject', 'withdraw', 'end'] as const).map((act) =>
    route('POST', `${ONE}/${act}`, decide(act)),
  ),
];
