import { z } from 'zod';
import { CHECKS, REFUSAL_CODES, REVIEW_STAGES } from './application-contract';

/** What a person says at the open step, read by the form and by its Server Action. The amount is not
 * among it: a person agrees to the one they looked at, which the page sends beside the values. */
export const NOTE_MAX = 500;

const shape = {
  outcome: z.enum(['', 'yes', 'return', 'refuse']),
  refusalCode: z.enum(['', ...REFUSAL_CODES]),
  /** The failed checks they approve in spite of. */
  setAside: z.array(z.enum(CHECKS)),
  note: z.string().trim().max(NOTE_MAX, `Keep the note to ${NOTE_MAX} characters.`),
  noInterest: z.boolean(),
};

export function decisionFormSchema(lowered: boolean) {
  return z.object(shape).superRefine((values, context) => {
    const say = (path: string, message: string) => {
      context.addIssue({ code: 'custom', path: [path], message });
    };
    if (values.outcome === '') say('outcome', 'Choose what you decide.');
    if (values.outcome === 'refuse' && values.refusalCode === '') {
      say('refusalCode', 'Choose the reason the member is told.');
    }
    const why = {
      yes:
        values.setAside.length > 0
          ? 'Say why this loan is right although a check is not passed.'
          : lowered
            ? 'Say why it is less than was asked for.'
            : null,
      return: 'Say what has to be corrected.',
      refuse: 'Say why. Only the staff see this.',
      '': null,
    }[values.outcome];
    if (why !== null && values.note === '') say('note', why);
    if (!values.noInterest) {
      say('noInterest', 'You can decide only when this is true.');
    }
  });
}
export type DecisionFormValues = z.input<ReturnType<typeof decisionFormSchema>>;

export const NEW_DECISION: DecisionFormValues = {
  outcome: '',
  refusalCode: '',
  setAside: [],
  note: '',
  noInterest: false,
};

/** What goes beside the values: the step the page showed, and the amount where it is less. */
export const decidedOn = {
  stage: z.enum(REVIEW_STAGES),
  lessThanAsked: z
    .string()
    .regex(/^(\d{1,17}(\.\d{1,6})?)?$/)
    .transform((amount) => (amount === '' ? null : amount)),
};
