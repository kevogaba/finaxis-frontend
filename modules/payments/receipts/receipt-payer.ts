import 'server-only';
import type { ActionResult } from '@/lib/api/action-result';
import { apiSearch } from '@/lib/api/tenant-api';
import type { Explained } from '@/modules/members/applications/draft-input';
import { memberPageSchema } from '@/modules/members/register/member-contract';

/** What every way of receiving a member's money shares. */

/** The one member with this number the caller can view. The number goes in the search's body. */
export async function findMember(memberNumber: string): Promise<string | null> {
  const { items } = await apiSearch(
    '/api/v1/members/search',
    { member_number: memberNumber, page: 0, size: 2 },
    memberPageSchema,
  );
  return items[0]?.id ?? null;
}

export const NO_SUCH_MEMBER: ActionResult = {
  ok: false,
  formError: 'Check the highlighted field and try again.',
  fieldErrors: { memberNumber: 'No member you can view has this number.' },
  code: 'validation_failed',
  requestId: null,
};

export const NOTHING_TAKEN = 'Nothing was recorded.';

/** What stops money from any member, however it came. */
export const ANY_MONEY: readonly Explained[] = [
  [
    'payments.receipt_member_left',
    `This member has left the institution, so no money is taken for them. ${NOTHING_TAKEN}`,
  ],
  [
    'payments.clearing_not_designated',
    `The institution hasn’t chosen the account money passes through when it is received. ${NOTHING_TAKEN} Ask whoever keeps the accounts to set it.`,
  ],
];
