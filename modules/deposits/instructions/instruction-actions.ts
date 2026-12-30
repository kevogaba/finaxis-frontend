'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { familyInfo } from '../families';
import { instructionsPath } from './instruction-rules';
import { instructionBody, sentInstructionSchema } from './instruction-schemas';

const CLOSED: Explained = [
  'deposits.account_closed',
  'The account is closed, so nothing can change on it.',
];
const EXPLAINED: readonly Explained[] = [
  CLOSED,
  [
    'deposits.instruction_account_invalid',
    'Money can’t leave this account by an instruction. Choose another savings account.',
  ],
  [
    'deposits.instruction_target_invalid',
    'The money can’t go there. The account may have been closed.',
    { to: 'Choose another account.' },
  ],
  [
    'deposits.instruction_schedule_invalid',
    'The first day has to be after today, and the last day not before it.',
    { startsOn: 'Check the first and last day.' },
  ],
  [
    'deposits.amount_invalid',
    'Enter an amount above zero, with no more decimals than the currency allows.',
    { amount: 'Check the amount.' },
  ],
  [
    'deposits.signatories_insufficient',
    'Not enough of the people who may sign were named.',
    { signedBy: 'Tick everybody who signed. One of them may no longer be allowed to.' },
  ],
  [
    'deposits.business_date_missing',
    'The institution has no business date yet. Ask your administrator to open it.',
  ],
];

const api = (accountId: string) =>
  `${familyInfo('savings').accountsApi}/${accountId}/standing-instructions`;

const createInput = z
  .object({ idempotencyKey: z.uuid(), accountId: uuidSchema, values: z.string() })
  .transform((input, context) => ({
    ...input,
    values: formValues(sentInstructionSchema)(input, context),
  }));

/** Records what the member wants moved again and again. Nothing moves until its first day. */
export async function createInstruction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(createInput, formData, async ({ accountId, values, idempotencyKey }) => {
      await apiPost(api(accountId), instructionBody(values), idempotencyKey);
      refresh();
      redirect(instructionsPath(accountId));
    }),
    EXPLAINED,
  );
}

const actInput = z.object({
  idempotencyKey: z.uuid(),
  accountId: uuidSchema,
  instructionId: uuidSchema,
  act: z.enum(['pause', 'resume', 'end']),
});

/** Pauses an instruction, starts it again or ends it for good. */
export async function changeInstruction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(actInput, formData, ({ accountId, instructionId, act, idempotencyKey }) =>
      apiPost(`${api(accountId)}/${instructionId}/${act}`, {}, idempotencyKey),
    ),
    [
      CLOSED,
      [
        'deposits.instruction_state_invalid',
        'This can’t be done now. The instruction was changed meanwhile, or has no day left. Reload the page.',
      ],
    ],
  );
}
