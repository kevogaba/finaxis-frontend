import { z } from 'zod';
import { messageEvent, type Placeholder } from './message-catalogue';

/** The save form's rules, which are the platform's (`NotificationTemplateService`). */

const SUBJECT_LIMIT = 200;
const EMAIL_LIMIT = 4000;
const SMS_LIMIT = 480;

/** Which message a form is for. */
export interface MessageKey {
  eventCode: string;
  channel: string;
}

export const bodyLimit = (channel: string) => (channel === 'EMAIL' ? EMAIL_LIMIT : SMS_LIMIT);

/** An SMS is counted in characters as people see them, an email as the platform's request bound does. */
export const bodyLength = (body: string, channel: string) =>
  channel === 'EMAIL' ? body.length : Array.from(body).length;

const CONTROL = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/;
const PLACEHOLDER = /\{([a-z_]+)\}/g;
const atMost = (limit: number) => `Use at most ${limit.toLocaleString('en')} characters.`;

/** What is wrong with a text's placeholders, or `null` (`TemplateText.usesOnly`). */
function placeholderProblem(text: string, allowed: readonly Placeholder[]): string | null {
  const unknown = Array.from(text.matchAll(PLACEHOLDER)).find(
    ([, name]) => !allowed.some((known) => known === name),
  );
  if (/[{}]/.test(text.replace(PLACEHOLDER, ''))) {
    return 'Use { and } only around a placeholder, as in {member_name}.';
  }
  return unknown ? `${unknown[0]} can’t be used in this message.` : null;
}

function subjectProblem(subject: string, allowed: readonly Placeholder[]): string | null {
  if (subject.trim() === '') return 'Enter the subject.';
  if (subject.length > SUBJECT_LIMIT) return atMost(SUBJECT_LIMIT);
  if (CONTROL.test(subject) || /[\n\u2028\u2029]/.test(subject)) {
    return 'Use one line, without tabs or other control characters.';
  }
  return placeholderProblem(subject, allowed);
}

function bodyProblem(
  body: string,
  channel: string,
  allowed: readonly Placeholder[],
  required: readonly Placeholder[],
): string | null {
  if (body.trim() === '') return 'Enter the message.';
  if (bodyLength(body, channel) > bodyLimit(channel)) return atMost(bodyLimit(channel));
  if (CONTROL.test(body)) return 'Remove the tab or other control character.';
  const missing = required.find((name) => !body.includes(`{${name}}`));
  return (
    placeholderProblem(body, allowed) ??
    (missing ? `Include {${missing}}: the message is sent to give it.` : null)
  );
}

export interface MessageFormValues {
  /** Empty for an SMS, which has none. */
  subject: string;
  body: string;
  active: boolean;
}

/** The problems of a message's texts, by field. */
export function checkMessage(
  { eventCode, channel }: MessageKey,
  { subject, body }: Pick<MessageFormValues, 'subject' | 'body'>,
  context: z.RefinementCtx,
): void {
  const { placeholders = [], required = [] } = messageEvent(eventCode) ?? {};
  const found = {
    subject: channel === 'EMAIL' ? subjectProblem(subject, placeholders) : null,
    body: bodyProblem(body, channel, placeholders, required),
  };
  for (const [field, message] of Object.entries(found)) {
    if (message) context.addIssue({ code: 'custom', path: [field], message });
  }
}

export function messageFormSchema(key: MessageKey) {
  return z
    .object({ subject: z.string(), body: z.string(), active: z.boolean() })
    .superRefine((values, context) => {
      checkMessage(key, values, context);
    });
}
