'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { toWireDate } from '@/lib/accounting/wire-date';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiPut } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { INTEREST_ROUTES } from '@/modules/administration/bylaws/bylaw-contract';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { findMember, NO_SUCH_MEMBER } from '@/modules/payments/receipts/receipt-payer';
import { payerSchema } from '@/modules/shares/accounts/payment-schemas';
import { familyInfo } from '../families';
import { PRODUCT_TYPES } from '../products/deposit-product-contract';
import { accountPath, monthlyPath, openAccountPath } from './deposit-account-rules';
import {
  detailsBody,
  detailsFormSchema,
  monthlyAmountSchema,
  openAccountBody,
  openAccountSchema,
} from './deposit-account-schemas';

const NOT_SAVED = 'Nothing was saved.';
const BELOW_LEAST = 'This is below the least monthly amount in the by-laws.';

const EXPLAINED: readonly Explained[] = [
  ['deposits.member_not_eligible', `An account is opened for an active member only. ${NOT_SAVED}`],
  [
    'deposits.member_kyc_expired',
    `This member's identity documents or their review have expired, so no account can be opened. Bring them up to date on the member's record first.`,
  ],
  [
    'deposits.product_unknown',
    'This product no longer exists.',
    { productId: 'Choose another product.' },
  ],
  [
    'deposits.product_not_in_force',
    'This product has no approved rules in force today.',
    { productId: 'Choose another product.' },
  ],
  [
    'deposits.account_exists',
    'The member already has this account, or one was opened at the same moment. Look on their Deposits tab.',
  ],
  [
    'deposits.account_details_invalid',
    'Something here doesn’t suit this kind of savings. Check the dates and the amount, then try again.',
  ],
  ['deposits.account_closed', `The account is closed, so nothing can change on it. ${NOT_SAVED}`],
  ['deposits.plan_below_minimum', BELOW_LEAST, { monthlyAmount: BELOW_LEAST, amount: BELOW_LEAST }],
  [
    'deposits.plan_start_invalid',
    'A monthly amount starts this month or in one of the next twelve.',
    { from: 'Choose another month.' },
  ],
  [
    'deposits.business_date_missing',
    'The institution has no business date yet. Ask your administrator to open it.',
  ],
  [
    'idempotency_key_reused',
    'Your first try was saved, without what you changed since. Reload the page.',
  ],
];

const saverInput = z
  .object({ idempotencyKey: z.uuid(), values: z.string() })
  .transform((input, context) => ({ values: formValues(payerSchema)(input, context) }));

/** Finds whose account it is. The number goes in the search's body and only the member's id in the
 * address (ADR 0062 P11). */
export async function findSaver(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const search = { unknown: false };
  const result = await runServerAction(saverInput, formData, async ({ values }) => {
    const memberId = await findMember(values.memberNumber);
    if (memberId !== null) redirect(openAccountPath(memberId));
    search.unknown = true;
  });
  return search.unknown ? NO_SUCH_MEMBER : result;
}

const terms = {
  productType: z.enum(PRODUCT_TYPES),
  currencyCode: z.string().regex(/^[A-Z]{3}$/),
};
const openInput = z
  .object({ idempotencyKey: z.uuid(), memberId: uuidSchema, ...terms, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(
      openAccountSchema({
        type: input.productType,
        currencyCode: input.currencyCode,
        today: null,
      }),
    )(input, context),
  }));
const opened = z.object({ id: uuidSchema });

/** Opens an empty account in the member's home branch, and shows it. */
export async function openDepositAccount(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(openInput, formData, async (input) => {
      const { productType, memberId, values, idempotencyKey } = input;
      const family = productType === 'MEMBER_DEPOSIT' ? 'bosa' : 'savings';
      const account = opened.parse(
        await apiPost(
          familyInfo(family).accountsApi,
          openAccountBody(values, memberId, productType),
          idempotencyKey,
        ),
      );
      redirect(accountPath(family, account.id));
    }),
    EXPLAINED,
  );
}

const detailsInput = z
  .object({ idempotencyKey: z.uuid(), accountId: uuidSchema, ...terms, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(
      detailsFormSchema({ type: input.productType, currencyCode: input.currencyCode, today: null }),
    )(input, context),
  }));

/** Replaces what is stated about a savings account: its name, the child and the goal. */
export async function changeSavingsDetails(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(detailsInput, formData, async (input) => {
      await apiPut(
        `${familyInfo('savings').accountsApi}/${input.accountId}/details`,
        detailsBody(input.values, input.productType),
        input.idempotencyKey,
      );
      refresh();
      redirect(accountPath('savings', input.accountId));
    }),
    EXPLAINED,
  );
}

const monthlyInput = z
  .object({
    idempotencyKey: z.uuid(),
    accountId: uuidSchema,
    currencyCode: terms.currencyCode,
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(monthlyAmountSchema({ currencyCode: input.currencyCode, today: null }))(
      input,
      context,
    ),
  }));

/** Records what the member agreed to pay each month from a month on. Earlier ones stay. */
export async function agreeMonthlyAmount(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(monthlyInput, formData, async ({ accountId, values, idempotencyKey }) => {
      await apiPost(
        `${familyInfo('bosa').accountsApi}/${accountId}/contribution-plans`,
        { monthly_amount: values.amount, effective_from: toWireDate(values.from) },
        idempotencyKey,
      );
      refresh();
      redirect(monthlyPath(accountId));
    }),
    EXPLAINED,
  );
}

const routeInput = z.object({
  idempotencyKey: z.uuid(),
  accountId: uuidSchema,
  /** Blank follows the by-laws. */
  route: z.union([z.literal('').transform(() => null), z.enum(INTEREST_ROUTES)]),
});

export async function chooseInterestRoute(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(routeInput, formData, (input) =>
      apiPut(
        `${familyInfo('bosa').accountsApi}/${input.accountId}/interest-route`,
        { interest_route: input.route },
        input.idempotencyKey,
      ),
    ),
    EXPLAINED,
  );
}
