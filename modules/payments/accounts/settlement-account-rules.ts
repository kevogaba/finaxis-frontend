import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, type PermissionHolder } from '@/auth/permissions';
import { formatAmount, trimToMinorUnit } from '@/lib/accounting/money';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import { SETTLEMENT_ACCOUNT_APPROVE, SETTLEMENT_ACCOUNT_PROPOSE } from '../payments-permissions';
import { proposalActs, type ProposalAct } from '../proposal-acts';
import type { AccountKind, AccountStatus, SettlementAccount } from './settlement-account-contract';

export const ACCOUNTS_PATH = '/payments/accounts';
export const accountPath = (accountId: string) => `${ACCOUNTS_PATH}/${accountId}`;

export const KIND_LABELS: Record<AccountKind, string> = {
  BANK: 'Bank account',
  MOBILE_MONEY_FLOAT: 'Mobile money float',
  CHEQUE_CLEARING: 'Cheque clearing',
};

/** What each kind is for, where one is chosen. */
export const KIND_CHOICES: Record<AccountKind, string> = {
  BANK: 'Bank account',
  MOBILE_MONEY_FLOAT: 'Mobile money float',
  CHEQUE_CLEARING: 'Cheque clearing (cheques received, until the bank pays them)',
};

export const STATUS_LABELS: Record<AccountStatus, string> = {
  PENDING: 'Pending approval',
  APPROVED: 'In use',
  REJECTED: 'Rejected',
  WITHDRAWN: 'Withdrawn',
  CLOSED: 'Closed',
};

/** The last characters a mask leaves, as in "ending 4821"; `null` when it hides them all. */
export function numberEnding(masked: string | null): string | null {
  const shown = masked?.replace(/^\*+/, '') ?? '';
  return shown === '' ? null : `ending ${shown}`;
}

const formatLimit = (amount: string, currencyCode: string): string =>
  formatAmount(trimToMinorUnit(amount, currencyCode), currencyCode, 'en-GB', 'code');

/** How much the institution means to keep on the account, in words. */
export function limitsText(minimum: string | null, maximum: string | null, currencyCode: string) {
  const least = minimum && formatLimit(minimum, currencyCode);
  const most = maximum && formatLimit(maximum, currencyCode);
  if (least && most) return `${least} to ${most}`;
  if (least) return `At least ${least}`;
  return most ? `At most ${most}` : 'No limits';
}

export const proposesAccounts = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews([SETTLEMENT_ACCOUNT_PROPOSE]));
const decidesAccounts = (holder: PermissionHolder): boolean =>
  canAllTenantWide(holder, withViews([SETTLEMENT_ACCOUNT_APPROVE]));

export type AccountAct = ProposalAct | 'edit' | 'close';

/** What this person can do to an account now. Its settings change without a second person: they never
 * say where its money is booked. */
export function accountActs(
  { status, proposedBy }: Pick<SettlementAccount, 'status' | 'proposedBy'>,
  callerId: string,
  holder: PermissionHolder,
  secondPerson: SwitchState,
): { acts: AccountAct[]; note?: string } {
  const [proposes, decides] = [proposesAccounts(holder), decidesAccounts(holder)];
  if (status === 'APPROVED') {
    return {
      acts: [...(proposes ? (['edit'] as const) : []), ...(decides ? (['close'] as const) : [])],
    };
  }
  if (status !== 'PENDING') return { acts: [] };
  return proposalActs({
    proposedBy,
    callerId,
    decides,
    proposes,
    secondPerson,
    subject: 'this account',
  });
}
