'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { apiPut } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { COMMON_FAILURES, namedFailure, type NamedFailures } from '../exchange-rates/named-failure';
import { MAX_LINES, sameSet, TOO_MANY_LINES } from './classification-rules';
import { classificationsPath, readClassifications } from './classification-service';

const CHANGED: ActionResult = {
  ok: false,
  formError:
    "Someone changed this account's reporting lines after you opened this page. Reload it to see their changes.",
  fieldErrors: {},
  code: 'classification_changed',
  requestId: null,
};

const FAILURES: NamedFailures = {
  ...COMMON_FAILURES,
  gl_account_unclassified: {
    formError:
      'Choose a line for each statement marked as required, and for at least one return where your pack requires returns.',
  },
  classification_line_invalid: {
    formError: 'One of these lines is no longer in force. Reload the page and choose again.',
  },
  classification_not_applicable: {
    formError:
      "This account's class can't take one of these lines. An equity account can't be on a cash line, for example. Choose another line.",
  },
  classification_pack_missing: {
    formError:
      'Your institution has no regulatory pack in force, so its accounts have no reporting lines.',
  },
  gl_account_not_amendable: {
    formError:
      "Reporting lines can't change while the account is awaiting approval or cancelled. Refresh and check.",
  },
  gl_account_not_the_maker: {
    formError: 'Only the author of a draft can change its reporting lines.',
  },
  gl_account_not_found: {
    formError: 'This account no longer exists. Go back to the chart and check.',
  },
  idempotency_key_reused: {
    formError: 'This form was already sent with different values. Reload the page and check.',
  },
  forbidden: { formError: "You don't have permission to change reporting lines." },
};

/** A JSON list of items; anything else fails validation rather than throwing. */
const itemsSchema = z
  .string()
  .transform((text, issues): unknown => {
    try {
      return JSON.parse(text);
    } catch {
      issues.addIssue({ code: 'custom', message: 'Not a list.' });
      return z.NEVER;
    }
  })
  .pipe(
    z
      .array(z.object({ scheme: z.string(), statementCode: z.string(), lineId: uuidSchema }))
      .max(MAX_LINES, TOO_MANY_LINES),
  );

const input = z.object({
  idempotencyKey: z.uuid(),
  accountId: uuidSchema,
  /** The set the page opened on. The platform takes no version, so it is compared first. */
  opened: itemsSchema,
  items: itemsSchema,
});

/** Replaces the account's reporting lines (`gl_account.update`), then opens its record. */
export async function classifyAccountAction(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const outcome = { changed: false };
  const result = await runServerAction(input, formData, async (values) => {
    const stored = await readClassifications(values.accountId);
    // A set already as wanted is a retry of a save that landed.
    if (!sameSet(stored, values.opened) && !sameSet(stored, values.items)) {
      outcome.changed = true;
      return;
    }
    await apiPut(
      classificationsPath(values.accountId),
      {
        classifications: values.items.map((item) => ({
          scheme: item.scheme,
          statement_code: item.statementCode,
          reporting_line_id: item.lineId,
        })),
      },
      values.idempotencyKey,
    );
    refresh();
    // Rethrown by runServerAction (unstable_rethrow).
    redirect(`/accounting/accounts/${values.accountId}`);
  });
  return outcome.changed ? CHANGED : namedFailure(result, FAILURES);
}
