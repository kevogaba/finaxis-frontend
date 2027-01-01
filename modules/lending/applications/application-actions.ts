'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost, apiPostFile, apiPut } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { DOCUMENTS_EXPLAINED } from '@/modules/members/applications/documents-explained';
import { documentFile } from '@/modules/members/applications/documents-schema';
import { explainAll, formValues, startInput } from '@/modules/members/applications/draft-input';
import { findMember, NO_SUCH_MEMBER } from '@/modules/payments/receipts/receipt-payer';
import { payerSchema } from '@/modules/shares/accounts/payment-schemas';
import { LOAN_KINDS } from '../loans/loan-contract';
import { applicationChangedSchema } from './application-contract';
import { explainApplication, explainDecision } from './application-explained';
import {
  applicationPath,
  APPLICATIONS_API,
  applyPath,
  papersPath,
  requestPath,
} from './application-rules';
import {
  applicationAnswers,
  applicationFormSchema,
  paperUploadSchema,
} from './application-schemas';
import { STAGE_WORDS } from './decision-rules';
import { decidedOn, decisionFormSchema } from './decision-schemas';

const borrowerInput = startInput(payerSchema);

/** Finds who the loan is for. The number goes in the search's body and only the member's id in the
 * address (ADR 0062 P11). */
export async function findBorrower(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const search = { unknown: false };
  const result = await runServerAction(borrowerInput, formData, async ({ values }) => {
    const memberId = await findMember(values.memberNumber);
    if (memberId !== null) redirect(applyPath(memberId));
    search.unknown = true;
  });
  return search.unknown ? NO_SUCH_MEMBER : result;
}

const schema = applicationFormSchema();
const newInput = z
  .object({
    idempotencyKey: z.uuid(),
    memberId: uuidSchema,
    kind: z.enum(LOAN_KINDS).default('NEW'),
    /** The running loan to change: for every kind but a new loan. */
    loanId: uuidSchema.optional(),
    values: z.string(),
  })
  .transform((input, context) => ({ ...input, values: formValues(schema)(input, context) }));

/** Writes the application down as a draft of the officer's own, and shows it. */
export async function startApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainApplication(
    await runServerAction(
      newInput,
      formData,
      async ({ memberId, kind, loanId, values, idempotencyKey }) => {
        const { id } = applicationChangedSchema.parse(
          await apiPost(
            APPLICATIONS_API,
            {
              member_id: memberId,
              loan_product_id: values.productId,
              kind,
              ...(kind !== 'NEW' && { changes_loan_id: loanId }),
              answers: applicationAnswers(values, true),
            },
            idempotencyKey,
          ),
        );
        redirect(applicationPath(id));
      },
    ),
  );
}

const draft = {
  idempotencyKey: z.uuid(),
  applicationId: uuidSchema,
  rowVersion: z.coerce.number().int().min(0),
};
const changeInput = z
  .object({ ...draft, part: z.enum(['loan', 'finances']), values: z.string() })
  .transform((input, context) => ({ ...input, values: formValues(schema)(input, context) }));

/** Saves one part of a draft. The platform takes the loan whole each time, and the finances whole or
 * not at all. */
export async function saveApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainApplication(
    await runServerAction(
      changeInput,
      formData,
      async ({ applicationId, rowVersion, part, values, idempotencyKey }) => {
        await apiPut(
          `${APPLICATIONS_API}/${applicationId}`,
          {
            row_version: rowVersion,
            answers: applicationAnswers(values, part === 'finances'),
          },
          idempotencyKey,
        );
        refresh();
        redirect(part === 'loan' ? applicationPath(applicationId) : requestPath(applicationId));
      },
    ),
  );
}

/** Sends a draft to the people who decide. */
export async function submitApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainApplication(
    await runServerAction(
      z.object(draft),
      formData,
      ({ applicationId, rowVersion, idempotencyKey }) =>
        apiPost(
          `${APPLICATIONS_API}/${applicationId}/submit`,
          { row_version: rowVersion },
          idempotencyKey,
        ),
    ),
  );
}

const withdrawInput = z.object({
  ...draft,
  reason: z
    .string()
    .trim()
    .min(3, 'Give a reason of at least 3 characters.')
    .max(500, 'Keep the reason to 500 characters.'),
});

/** Ends an application that the member no longer wants. */
export async function withdrawApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainApplication(
    await runServerAction(
      withdrawInput,
      formData,
      ({ applicationId, rowVersion, reason, idempotencyKey }) =>
        apiPost(
          `${APPLICATIONS_API}/${applicationId}/withdraw`,
          { row_version: rowVersion, reason },
          idempotencyKey,
        ),
    ),
  );
}

const explainPaper = (result: ActionResult): ActionResult =>
  explainAll(explainApplication(result), DOCUMENTS_EXPLAINED);

const paperInput = z.object({ ...draft, values: z.string() }).transform((input, context) => ({
  ...input,
  values: formValues(paperUploadSchema)(input, context),
}));

/** Adds one paper. The platform takes the file as the whole body, so it travels beside the values. */
export async function addPaper(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPaper(
    await runServerAction(
      z.intersection(paperInput, z.object({ file: documentFile })),
      formData,
      async ({ applicationId, rowVersion, values, file, idempotencyKey }) => {
        await apiPostFile(
          `${APPLICATIONS_API}/${applicationId}/documents/${values.type}?row_version=${rowVersion}`,
          file,
          idempotencyKey,
        );
        refresh();
        redirect(papersPath(applicationId));
      },
    ),
  );
}

/** Takes a paper off a draft. Its file is destroyed. */
export async function removePaper(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainPaper(
    await runServerAction(
      z.object({ ...draft, documentId: uuidSchema }),
      formData,
      ({ applicationId, documentId, rowVersion, idempotencyKey }) =>
        apiPost(
          `${APPLICATIONS_API}/${applicationId}/documents/${documentId}/remove`,
          { row_version: rowVersion },
          idempotencyKey,
        ),
    ),
  );
}

const decisionInput = z
  .object({ ...draft, ...decidedOn, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(decisionFormSchema(input.lessThanAsked !== null))(input, context),
  }));

/** Records what a person says at the open step, for good. */
export async function decideOnApplication(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const said = { setAside: false };
  const result = await runServerAction(
    decisionInput,
    formData,
    async ({ applicationId, rowVersion, stage, lessThanAsked, values, idempotencyKey }) => {
      const agrees = values.outcome === 'yes';
      said.setAside = agrees && values.setAside.length > 0;
      await apiPost(
        `${APPLICATIONS_API}/${applicationId}/decisions`,
        {
          row_version: rowVersion,
          outcome: agrees
            ? STAGE_WORDS[stage].outcome
            : values.outcome === 'refuse'
              ? 'REJECT'
              : 'RETURN',
          no_interest_declared: values.noInterest,
          ...(agrees && lessThanAsked !== null && { amount: lessThanAsked }),
          ...(said.setAside && { overridden_rules: values.setAside }),
          ...(values.note !== '' && { reason: values.note }),
          ...(values.outcome === 'refuse' && { refusal_code: values.refusalCode }),
        },
        idempotencyKey,
      );
      refresh();
      redirect(applicationPath(applicationId));
    },
  );
  return explainDecision(result, said.setAside);
}
