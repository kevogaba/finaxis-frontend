import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { compareAmounts, isPositiveAmount } from '@/lib/accounting/money';
import { fromWireDate } from '@/lib/accounting/wire-date';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { proposalActs, type ProposalActs } from '@/modules/payments/proposal-acts';
import { formatMoney } from '../products/loan-product-rules';
import { amountProblem } from '../products/loan-product-schemas';
import {
  FLAGS,
  type Flag,
  type Policy,
  type Rejection,
  type Scope,
  type Stage,
  type StageType,
} from './policy-contract';

export const POLICIES_PATH = '/loans/approval-rules';
export const NEW_POLICY_PATH = `${POLICIES_PATH}/new`;
export const policyPath = (policyId: string) => `${POLICIES_PATH}/${policyId}`;
export const nextPolicyPath = (policyId: string) => `${NEW_POLICY_PATH}?from=${policyId}`;

export const STAGE_TYPE_LABELS: Record<StageType, string> = {
  RECOMMENDATION: 'Recommendation',
  APPROVAL: 'Approval within a limit',
  COMMITTEE: 'Credit committee',
  BOARD: 'Board',
};
export const STAGE_TYPE_HELP: Record<StageType, string> = {
  RECOMMENDATION: 'Says yes or no to the people who decide. It decides nothing itself.',
  APPROVAL: 'Somebody approves it, up to the largest loan their own authority limit allows.',
  COMMITTEE: 'Members of the credit committee decide together.',
  BOARD: 'Members of the board decide together.',
};
export const FLAG_LABELS: Record<Flag, string> = {
  INSIDER: 'Loans to insiders',
  NEW_MEMBER: 'Loans to new members',
  TOP_UP: 'Top-ups of a running loan',
  RESTRUCTURE: 'Changes to a running loan',
  OVER_MULTIPLE: 'Loans above the deposit multiple',
};
/** What "Try a loan" asks about a loan, which may be several of them. */
export const KIND_LABELS: Record<Flag, string> = {
  INSIDER: 'An insider',
  NEW_MEMBER: 'A new member',
  TOP_UP: 'A top-up of a running loan',
  RESTRUCTURE: 'A change to a running loan',
  OVER_MULTIPLE: 'A loan above the deposit multiple',
};
export const SCOPE_LABELS: Record<Scope, string> = {
  BRANCH: "At the member's own branch",
  TENANT: 'Anywhere in the institution',
};
export const REJECTION_LABELS: Record<Rejection, string> = {
  ANY_REJECTS: 'One no ends the application',
  MAJORITY: 'It ends when the people who say no are more than half of those needed',
};

/** Said wherever these rules are approved: an application keeps the route it was submitted on. */
export const ROUTES_KEEP = 'Applications already submitted keep the stages they were given.';

/** A committee and the board decide for the whole institution, and by votes. */
export const votes = (type: StageType) => type === 'COMMITTEE' || type === 'BOARD';
export const decides = (type: StageType) => type !== 'RECOMMENDATION';

type Band = Pick<Stage, 'above' | 'upTo'>;

export function bandLabel({ above, upTo }: Band, currencyCode: string): string {
  const from = isPositiveAmount(above) ? `Above ${formatMoney(above, currencyCode)}` : null;
  const to = upTo === null ? null : `up to ${formatMoney(upTo, currencyCode)}`;
  if (from === null) return to === null ? 'Every amount' : `U${to.slice(1)}`;
  return to === null ? from : `${from}, ${to}`;
}
export const flagsLabel = (flags: readonly Flag[]): string =>
  flags.length === 0
    ? 'All loans'
    : `Only ${flags.map((flag) => FLAG_LABELS[flag].toLowerCase()).join(', or ')}`;
export const peopleLabel = ({ quorum, scope }: Pick<Stage, 'quorum' | 'scope'>): string =>
  `${quorum} ${quorum === 1 ? 'person' : 'people'}${scope === 'BRANCH' ? " at the member's branch" : ''}`;

const order = (one: Stage, next: Stage) =>
  one.sequence - next.sequence || compareAmounts(one.above, next.above);

/** The stages as an application meets them, each with its place in `stages`. */
export const inOrder = <S extends Stage>(stages: readonly S[]) =>
  stages
    .map((stage, index) => ({ stage, index }))
    .sort((one, next) => order(one.stage, next.stage));

/** One line for a list: who decides, and on what. */
export const decidersSummary = ({
  stages,
  currencyCode,
}: Pick<Policy, 'stages' | 'currencyCode'>) =>
  inOrder(stages)
    .filter(({ stage }) => decides(stage.type))
    .map(({ stage }) => {
      const what =
        stage.flags.length === 0 ? bandLabel(stage, currencyCode) : flagsLabel(stage.flags);
      // Only its first letter: the currency keeps its capitals.
      return `${STAGE_TYPE_LABELS[stage.type]}: ${what.charAt(0).toLowerCase()}${what.slice(1)}`;
    });

/** Whether the bands, taken together, leave no amount out. */
function coversEveryAmount(bands: readonly Band[]): boolean {
  let reached = '0';
  for (const { above, upTo } of [...bands].sort((one, next) =>
    compareAmounts(one.above, next.above),
  )) {
    if (compareAmounts(above, reached) === 1) return false;
    if (upTo === null) return true;
    if (compareAmounts(upTo, reached) === 1) reached = upTo;
  }
  return false;
}

/** The first thing wrong with a whole set of stages (platform `LoanPolicyRules`), or `null`. The law
 * may also ask for the committee on every loan, which only the platform knows. */
export function stagesProblem(stages: readonly Stage[]): string | null {
  if (stages.length === 0) return 'Add at least one stage.';
  const sorted = inOrder(stages).map(({ stage }) => stage);
  for (const [index, next] of sorted.entries()) {
    const one = sorted[index - 1];
    if (one?.sequence !== next.sequence) continue;
    if (one.upTo === null || compareAmounts(one.upTo, next.above) !== 0) {
      return `The stages numbered ${next.sequence} don't follow on from each other. Each must start at the amount where the one before it ends.`;
    }
  }
  const always = stages.filter(({ flags }) => flags.length === 0);
  if (!coversEveryAmount(always.filter(({ type }) => decides(type)))) {
    return 'Some amounts have nobody who decides on them. Add an approval, the credit committee or the board for all loans of every amount.';
  }
  const board = stages.filter(
    ({ type, flags }) => type === 'BOARD' && (flags.length === 0 || flags.includes('INSIDER')),
  );
  return coversEveryAmount(board)
    ? null
    : 'The board must decide on every loan to an insider. Add a board stage for loans to insiders, of every amount.';
}

export interface CurrentPolicies {
  /** What a loan submitted today goes through. */
  inForce: Policy | null;
  /** The last approved version, which the next one follows. It may start on a later day. */
  approved: Policy | null;
  pending: Policy | null;
}

const startsOn = ({ effectiveFrom }: Policy) => fromWireDate(effectiveFrom);

/** Whether the version has yet to start on `today` (ISO). */
export const startsLater = (policy: Policy, today: string): boolean => startsOn(policy) > today;

/** The version in force on `today`, which is already superseded once a later one is approved. */
export const inForceOn = (versions: readonly Policy[], today: string): Policy | null =>
  versions.find(
    (policy) =>
      (policy.status === 'APPROVED' || policy.status === 'SUPERSEDED') &&
      !startsLater(policy, today) &&
      (policy.effectiveTo === null || fromWireDate(policy.effectiveTo) >= today),
  ) ?? null;

export interface TriedLoan {
  amount: string;
  kinds: Flag[];
}

/** The loan that the address asks about, once its amount is one. */
export function triedLoanOf(params: URLSearchParams, currencyCode: string): TriedLoan | null {
  const amount = params.get('amount')?.trim() ?? '';
  if (amountProblem(amount, currencyCode) !== null) return null;
  const kinds = params.get('kind')?.split(',') ?? [];
  return { amount, kinds: FLAGS.filter((flag) => kinds.includes(flag)) };
}

export const viewsPolicies = (holder: PermissionHolder): boolean =>
  canTenantWide(holder, 'loan_policy.view');
export const proposesPolicies = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews(['loan_policy.propose']));

/** What this person can do to a version now, and why its proposer can't do it all. */
export const policyActs = (
  policy: Pick<Policy, 'status' | 'proposedBy'>,
  callerId: string,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): ProposalActs =>
  policy.status === 'PENDING'
    ? proposalActs({
        proposedBy: policy.proposedBy,
        callerId,
        decides: canAllTenantWide(holder, withViews(['loan_policy.approve'])),
        proposes: proposesPolicies(holder),
        secondPerson,
        subject: 'this version',
      })
    : { acts: [] };
