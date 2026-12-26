'use server';

import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { BackendApiError } from '@/auth/backend-api';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { explain } from '@/lib/api/explain-action-result';
import { apiPut } from '@/lib/api/tenant-api';
import { checkMessage } from './message-template-form-rules';
import { isMessageRef, messageApiPath, messageHref } from './message-template-query';
import { readMessageWordings } from './message-template-service';

const STALE = 'notification.template_stale';

const REFUSALS: readonly [code: string, formError: string, fieldErrors?: Record<string, string>][] =
  [
    [
      STALE,
      'This wording changed after you opened this page. Nothing was saved now. Copy what you need, then reload the page.',
    ],
    ['resource_not_found', 'This message isn’t sent this way. Nothing was saved.'],
    [
      'notification.template_language_unsupported',
      "Your institution's regulatory pack doesn't use this language. Nothing was saved.",
    ],
    [
      'notification.business_date_missing',
      'The institution has no business date yet, so its languages can’t be checked. Nothing was saved. Ask your administrator to open the business date.',
    ],
    [
      'notification.template_subject_invalid',
      'The subject was not accepted.',
      { subject: 'Use one line of at most 200 characters.' },
    ],
    [
      'notification.template_body_invalid',
      'The message was not accepted.',
      { body: 'Check the length, and remove any tab or other control character.' },
    ],
    [
      'notification.template_placeholder_invalid',
      'A placeholder was not accepted.',
      { body: 'Check the placeholders here and in the subject.' },
    ],
  ];

const explained = (result: ActionResult) =>
  REFUSALS.reduce((current, refusal) => explain(current, ...refusal), result);

const MESSAGE = {
  idempotencyKey: z.uuid(),
  eventCode: z.string(),
  channel: z.string(),
  language: z.string(),
  subject: z.string(),
  // A form sends its line breaks as CRLF, and the platform takes a line feed alone.
  body: z.string().transform((body) => body.replace(/\r\n?/g, '\n')),
};

const saveInput = z
  .object({
    ...MESSAGE,
    /** The version of the institution's wording the page was opened on; empty when it had none. */
    ownVersion: z.string().regex(/^\d*$/),
    active: z.enum(['true', 'false']).transform((active) => active === 'true'),
  })
  .refine(isMessageRef)
  .superRefine((input, context) => {
    checkMessage({ channel: input.channel }, input, context);
  });

const defaultInput = z
  .object({ ...MESSAGE, ownVersion: z.string().regex(/^\d+$/) })
  .refine(isMessageRef)
  .superRefine((input, context) => {
    checkMessage({ channel: input.channel }, input, context);
  });

/**
 * Saves the institution's wording of one message (`PUT .../{event_code}/{channel}/{language}`). The
 * platform refuses the version of a wording changed since the page was opened. A first wording has no
 * version to send, and would replace somebody else's, so for that one what is stored is read again
 * first. One that already says this is a retry's own first attempt.
 */
export async function saveMessageTemplate(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(saveInput, formData, async (input) => {
    const { body, active, ownVersion } = input;
    const subject = input.channel === 'EMAIL' ? input.subject : null;
    if (ownVersion === '') {
      const { own } = await readMessageWordings(input);
      const same = own?.body === body && own.active === active && own.subject === subject;
      if (own && !same) throw new BackendApiError(409, { code: STALE });
    }
    await apiPut(
      messageApiPath(input),
      {
        ...(subject === null ? {} : { subject }),
        body,
        active,
        ...(ownVersion === '' ? {} : { row_version: Number(ownVersion) }),
      },
      input.idempotencyKey,
    );
    refresh();
    redirect(messageHref(input));
  });
  return explained(result);
}

/**
 * Rewrites the platform's own wording of one message, which every institution without its own then
 * sends. The platform takes no default without the version it replaces, and none can be switched off.
 */
export async function saveDefaultTemplate(
  _previous: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const result = await runServerAction(defaultInput, formData, async (input) => {
    await apiPut(
      messageApiPath(input, 'defaults'),
      {
        ...(input.channel === 'EMAIL' ? { subject: input.subject } : {}),
        body: input.body,
        row_version: Number(input.ownVersion),
      },
      input.idempotencyKey,
    );
    refresh();
    redirect(messageHref(input, 'defaults'));
  });
  return explained(result);
}
