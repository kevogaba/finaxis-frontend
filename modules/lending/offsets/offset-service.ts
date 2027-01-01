import 'server-only';
import type { PermissionHolder } from '@/auth/permissions';
import { compareAmounts, sumAmounts } from '@/lib/accounting/money';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import {
  switchForOwn,
  type MakerCheckerKind,
} from '@/modules/administration/settings/settings-service';
import type { DepositAccount } from '@/modules/deposits/accounts/deposit-account-contract';
import type { DepositFamily } from '@/modules/deposits/families';
import { listDepositHolds } from '@/modules/deposits/requests/deposit-request-service';
import { memberAccounts } from '@/modules/deposits/transfers/transfer-service';
import { accountLabel } from '@/modules/deposits/transfers/transfer-rules';
import { listShareAccounts } from '@/modules/shares/accounts/share-account-service';
import { viewsShareAccounts } from '@/modules/shares/shares-permissions';
import type { Loan } from '../loans/loan-contract';
import { viewsLoans } from '../loans/loan-rules';
import { getLoan } from '../loans/loan-service';
import {
  asksFrom,
  canPay,
  offsetApproval,
  pledgedFor,
  type OffsetApproval,
  type PayingAccount,
} from './offset-rules';

/** The most share accounts of one member the form offers: one for each share product. */
const MOST_SHARES = 100;

/** What one deposit account can give: what is free of it, and what is kept of it for this very loan. */
async function fromDeposits(
  family: DepositFamily,
  account: DepositAccount,
  loan: Loan,
): Promise<PayingAccount> {
  const { id, balance, availableBalance } = account;
  const held = compareAmounts(availableBalance, balance) < 0;
  const holds = held ? await listDepositHolds(family, id, { page: 0, size: 100 }) : { items: [] };
  const pledged = pledgedFor(loan, id, holds.items);
  return {
    ...{ payer: family, id, pledged, label: accountLabel(account) },
    most: sumAmounts([availableBalance, pledged]),
  };
}

/** The member's own accounts that could pay this loan, of those this person may ask for. A read that
 * fails rejects: a member with no account is something else. */
export async function payingAccounts(
  loan: Loan,
  holder: PermissionHolder,
  /** Whether the law and the form have all they need to offer shares. */
  withShares: boolean,
): Promise<{ accounts: PayingAccount[]; more: boolean }> {
  const { memberId, currencyCode } = loan;
  const [deposits, shares] = await Promise.all([
    memberAccounts(memberId, holder),
    withShares && viewsShareAccounts(holder)
      ? listShareAccounts({ memberId, status: 'OPEN', page: 0, size: MOST_SHARES })
      : null,
  ]);
  const of = (family: DepositFamily) =>
    deposits[family]
      .filter((account) => account.currencyCode === currencyCode && canPay(account))
      .filter(({ branchId }) => asksFrom(holder, family, branchId))
      .map((account) => fromDeposits(family, account, loan));
  const usable = await Promise.all([...of('bosa'), ...of('savings')]);
  const held = (shares?.items ?? [])
    .filter((account) => account.currencyCode === currencyCode)
    .filter(({ branchId }) => asksFrom(holder, 'shares', branchId))
    .map(({ id, accountNumber, productName, paidAmount }) => ({
      ...{ payer: 'shares' as const, id, label: `${productName}, ${accountNumber}` },
      ...{ most: paidAmount, pledged: '0' },
    }));
  return {
    accounts: [...usable, ...held].filter(({ most }) => compareAmounts(most, '0') > 0),
    more: deposits.more || (shares !== null && shares.page.totalItems > shares.items.length),
  };
}

/** The loans these requests pay, by id, of those the reader can open: one read each, because a request
 * names its loan by id alone (LG-14). */
export async function offsetLoans(
  references: readonly string[],
  holder: PermissionHolder,
): Promise<ReadonlyMap<string, Loan>> {
  if (!viewsLoans(holder)) return new Map();
  const ids = [...new Set(references)].filter((id) => UUID_PATTERN.test(id));
  const read = await Promise.all(
    ids.map(async (id) => {
      const loan = await load(getLoan(id));
      return loan.ok ? ([[id, loan.value]] as const) : [];
    }),
  );
  return new Map(read.flat());
}

/** The loan of one request that waits, and whether the reader could approve it. */
export async function readOffsetApproval(
  { reference, own }: { reference: string; own: boolean },
  switchKind: Extract<MakerCheckerKind, 'deposit_offsets' | 'share_offsets'>,
  approver: Omit<Parameters<typeof offsetApproval>[1], 'branchName'> & {
    nameBranch: (branchId: string) => Promise<string>;
  },
): Promise<{ loan: Loan | undefined; approval: OffsetApproval }> {
  const { nameBranch, ...rest } = approver;
  const [loans, secondPerson] = await Promise.all([
    offsetLoans([reference], rest.holder),
    switchForOwn(own, switchKind, rest.holder),
  ]);
  const loan = loans.get(reference);
  const branchName = loan === undefined ? '' : await nameBranch(loan.branchId);
  return {
    loan,
    approval: { ...offsetApproval(loan ?? null, { ...rest, branchName }), secondPerson },
  };
}
