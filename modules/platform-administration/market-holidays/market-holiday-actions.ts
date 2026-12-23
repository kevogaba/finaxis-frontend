'use server';

import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPatch, apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import {
  marketHolidayFormSchema,
  marketHolidayBody,
  marketHolidayRenameSchema,
} from './market-holiday-rules';

const PATH = '/api/v1/platform/market-holidays';
const LIST = '/platform-admin/market-holidays';

const idempotencyKey = z.uuid();

/**
 * Adds a holiday: the form's fields and its key. The platform applies it at once, so a success
 * returns to the list, where it shows on its date. A refusal is named by its code, never its detail.
 */
export async function createMarketHoliday(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(
    marketHolidayFormSchema.extend({ idempotencyKey }),
    formData,
    async ({ idempotencyKey: key, ...form }) => {
      await apiPost(PATH, marketHolidayBody(form), key);
      // Rethrown by runServerAction (unstable_rethrow): the author lands on the list filtered to
      // the market and date it just added, so the new row is in view.
      const query = new URLSearchParams({
        market_code: form.marketCode,
        from: form.holidayDate,
        to: form.holidayDate,
      });
      redirect(`${LIST}?${query.toString()}`);
    },
  );
}

/** Renames an ACTIVE holiday. The platform refuses a cancelled one (409), which the dialog names. */
export async function renameMarketHoliday(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(marketHolidayRenameSchema, formData, (input) =>
    apiPatch(`${PATH}/${input.holidayId}`, { name: input.name.trim() }, input.idempotencyKey),
  );
}

const cancelInput = z.object({ idempotencyKey, holidayId: uuidSchema });

/** Cancels an ACTIVE holiday whose date the market has not reached (the platform's 422 otherwise). */
export async function cancelMarketHoliday(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  return runServerAction(cancelInput, formData, (input) =>
    apiPost(`${PATH}/${input.holidayId}/cancel`, {}, input.idempotencyKey),
  );
}
