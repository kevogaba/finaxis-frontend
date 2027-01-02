import 'server-only';
import type { PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { getMemberSignatories } from '@/modules/members/record/member-record-service';
import { getMemberPayoutAccounts } from '@/modules/payments/payout-accounts/payout-account-service';
import { viewsPayouts } from '@/modules/payments/payments-permissions';
import { APPLICATIONS_API } from '../applications/application-rules';
import type { LoanPayout } from '../loans/loan-contract';
import { listLoanPayouts, listLoans } from '../loans/loan-service';
import { loanOfferSchema } from '../products/loan-product-contract';
import { payoutOutlookSchema } from './agreement-contract';

const path = (id: string) => `${APPLICATIONS_API}/${uuidSchema.parse(id)}`;

/** The latest offer, as it was made. */
export async function getOffer(applicationId: string) {
  return await apiGet(`${path(applicationId)}/offer`, loanOfferSchema);
}

/** What paying the loan out, or `amount` of it, would do today. It is refused where the payout would
 * be. */
export async function getPayoutOutlook(applicationId: string, amount?: string) {
  return await apiGet(
    `${path(applicationId)}/payout-outlook${toQueryString({ amount })}`,
    payoutOutlookSchema,
  );
}

/** Loans of one application, and payouts of each: a loan that was undone is followed by another. */
const LOANS = 10;
const PAYOUTS = 100;

/** How the loan of an application was paid out, the newest first, those that came back included. `null`
 * when it can't be read. */
export async function payoutsOfApplication(applicationId: string): Promise<LoanPayout[] | null> {
  const loans = await load(listLoans({ applicationId, page: 0, size: LOANS }));
  if (!loans.ok) return null;
  const read = await Promise.all(
    loans.value.items.map(({ id }) => load(listLoanPayouts(id, { page: 0, size: PAYOUTS }))),
  );
  return read.every((each) => each.ok)
    ? read
        .flatMap((each) => each.value.items)
        .toSorted((a, b) => Date.parse(b.paidAt) - Date.parse(a.paidAt))
    : null;
}

/** Who may sign for a joint, group or company member, and how many must; `required` is `null` for an
 * individual, who signs alone. */
export async function agreementSigners(memberId: string) {
  const { required, signatories } = await getMemberSignatories(memberId);
  return {
    required,
    signers: signatories
      .filter(({ counts }) => counts)
      .map((person) => ({
        id: person.memberId,
        name: person.displayName ?? `Member ${shortId(person.memberId)}`,
      })),
  };
}

/** Where the member is paid by bank and by mobile money, masked; `null` where the reader may not see
 * it. */
export async function approvedWays(memberId: string, holder: PermissionHolder) {
  if (!viewsPayouts(holder)) return null;
  const read = await load(getMemberPayoutAccounts(memberId));
  if (!read.ok) return null;
  const approved = read.value.filter(({ status }) => status === 'APPROVED');
  const account = (channel: string) =>
    approved.find((each) => each.channel === channel)?.accountMasked ?? null;
  return { BANK: account('BANK'), MOBILE_MONEY: account('MOBILE_MONEY') };
}
