'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { APPLICATIONS_API } from '../applications/application-rules';
import { changesPath } from '../loans/loan-rules';
import { explainStart } from './change-explained';

const startInput = z.object({
  idempotencyKey: z.uuid(),
  applicationId: uuidSchema,
  rowVersion: z.coerce.number().int().min(0),
});
const startedSchema = z.object({ loan_id: uuidSchema });

/** Gives a running loan the payments that the member agreed to, for good. */
export async function startPayments(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainStart(
    await runServerAction(
      startInput,
      formData,
      async ({ applicationId, rowVersion, idempotencyKey }) => {
        const { loan_id: loanId } = startedSchema.parse(
          await apiPost(
            `${APPLICATIONS_API}/${applicationId}/new-schedule`,
            { row_version: rowVersion },
            idempotencyKey,
          ),
        );
        refresh();
        redirect(changesPath(loanId));
      },
    ),
  );
}
