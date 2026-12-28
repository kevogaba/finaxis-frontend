'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { toWireDate } from '@/lib/accounting/wire-date';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { derivedKey } from '@/lib/api/derived-key';
import { load } from '@/lib/api/load';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { explainAll, formValues, type Explained } from '@/modules/members/applications/draft-input';
import { listFormSchema, monthFormSchema } from './cycle-form';
import { CYCLES_API } from './cycle-query';
import { cyclePath } from './cycle-rules';

const RELOAD = 'Reload the page.';
const DAY: Explained = [
  'payments.business_day_not_open',
  "The business day is not open, so this can't be done now.",
];
const LAYOUT: Explained = [
  'payments.file_profile_not_usable',
  'This layout is no longer in use. Choose another.',
  { layoutId: 'No longer in use.' },
];
const WAITING: Explained = [
  'payments.checkoff_remittance_waiting',
  "A file of this employer isn't finished yet. Finish or withdraw it first.",
];

/** Opens the month of an employer and has its list made. Where the list can't be asked for, the month
 * is open all the same, and its page offers to make it. */
export async function startMonth(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(
      z.object({ idempotencyKey: z.uuid(), values: z.string() }).transform((input, context) => ({
        ...input,
        values: formValues(monthFormSchema)(input, context),
      })),
      formData,
      async ({ values, idempotencyKey }) => {
        const { id } = z
          .object({ id: uuidSchema })
          .parse(
            await apiPost(
              CYCLES_API,
              { employer_id: values.employerId, period: toWireDate(values.month) },
              idempotencyKey,
            ),
          );
        await load(
          apiPost(
            `${CYCLES_API}/${id}/schedule`,
            { schedule_profile_id: values.layoutId },
            derivedKey(idempotencyKey, 'schedule'),
          ),
        );
        redirect(cyclePath(id));
      },
    ),
    [
      [
        'payments.checkoff_cycle_exists',
        'This month was already started for this employer. Look for it under Check-off.',
        { month: 'Already started.' },
      ],
      [
        'payments.checkoff_employer_inactive',
        'This employer is no longer in use.',
        { employerId: 'No longer in use.' },
      ],
      [
        'payments.checkoff_period_invalid',
        `The business date has moved to another month. ${RELOAD}`,
        { month: 'Only this month or the next one.' },
      ],
      DAY,
      ['idempotency_key_reused', 'Your first try was sent. Look for it under Check-off.'],
    ],
  );
}

/** Has the list of a month made, in place of the one it has. */
export async function makeList(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(
      z
        .object({ idempotencyKey: z.uuid(), cycleId: uuidSchema, values: z.string() })
        .transform((input, context) => ({
          ...input,
          values: formValues(listFormSchema)(input, context),
        })),
      formData,
      async ({ cycleId, values, idempotencyKey }) => {
        await apiPost(
          `${CYCLES_API}/${cycleId}/schedule`,
          { schedule_profile_id: values.layoutId },
          idempotencyKey,
        );
        redirect(cyclePath(cycleId));
      },
    ),
    [
      [
        'payments.checkoff_wrong_status',
        "The list can't be made now: it is being made, or the employer has answered it.",
      ],
      ['payments.checkoff_period_over', 'This month is over. Start the next one instead.'],
      LAYOUT,
      WAITING,
      DAY,
    ],
  );
}

/** Closes a month for good. */
export async function closeMonth(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return explainAll(
    await runServerAction(
      z.object({ idempotencyKey: z.uuid(), cycleId: uuidSchema }),
      formData,
      ({ cycleId, idempotencyKey }) =>
        apiPost(`${CYCLES_API}/${cycleId}/close`, {}, idempotencyKey),
    ),
    [
      ['payments.checkoff_wrong_status', `This can't be closed now. ${RELOAD}`],
      ['payments.checkoff_period_not_over', 'The month is not over yet.'],
      WAITING,
      DAY,
    ],
  );
}
