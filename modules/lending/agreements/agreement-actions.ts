'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { toQueryString } from '@/lib/api/query-string';
import { apiPost, apiPostFile } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { documentFile } from '@/modules/members/applications/documents-schema';
import { formValues } from '@/modules/members/applications/draft-input';
import { amountField } from '@/modules/deposits/withdrawals/withdrawal-schemas';
import { APPLICATIONS_API } from '../applications/application-rules';
import { loanPayoutsPath } from '../loans/loan-rules';
import { paidOutSchema } from './agreement-contract';
import { explainPayout, explainSigning } from './agreement-explained';
import { offerPath } from './agreement-rules';
import { payOutSchema, signingSchema } from './agreement-schemas';

const agreed = {
  idempotencyKey: z.uuid(),
  applicationId: uuidSchema,
  rowVersion: z.coerce.number().int().min(0),
};

const signingInput = z.object({ ...agreed, values: z.string() }).transform((input, context) => ({
  ...input,
  values: formValues(signingSchema)(input, context),
}));

/** Records that the member signed the agreement. The platform takes the paper as the whole body, and
 * keeps back the deposits that cover the loan. */
export async function recordSigning(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainSigning(
    await runServerAction(
      z.intersection(signingInput, z.object({ file: documentFile })),
      formData,
      async ({ applicationId, rowVersion, values, file, idempotencyKey }) => {
        const signers = values.signedBy.map((id) => `&signed_by=${id}`).join('');
        await apiPostFile(
          `${APPLICATIONS_API}/${applicationId}/acceptance${toQueryString({ row_version: rowVersion })}${signers}`,
          file,
          idempotencyKey,
        );
        refresh();
        redirect(offerPath(applicationId));
      },
    ),
  );
}

const payOutInput = z
  .object({
    ...agreed,
    /** Empty for all that is left. */
    amount: z.union([z.literal(''), amountField]),
    values: z.string(),
  })
  .transform((input, context) => ({
    ...input,
    values: formValues(payOutSchema)(input, context),
  }));

/** Pays a loan out, or a part of it, for good. */
export async function payOut(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPayout(
    await runServerAction(
      payOutInput,
      formData,
      async ({ applicationId, rowVersion, amount, values, idempotencyKey }) => {
        const { loan_id: loanId } = paidOutSchema.parse(
          await apiPost(
            `${APPLICATIONS_API}/${applicationId}/payouts`,
            {
              row_version: rowVersion,
              channel: values.channel,
              ...(amount !== '' && { amount }),
            },
            idempotencyKey,
          ),
        );
        refresh();
        redirect(loanPayoutsPath(loanId));
      },
    ),
  );
}
