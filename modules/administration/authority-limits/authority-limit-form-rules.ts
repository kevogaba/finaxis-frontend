import { z } from 'zod';
import { toWireDate } from '@/lib/accounting/wire-date';
import { AUTHORITY_OPERATION_CLASSES, AUTHORITY_SUBJECT_TYPES } from './authority-limit-contract';

/**
 * The propose form's rules (`POST /api/v1/tenant/authority-limits`, platform #508). Client-safe: the
 * form and the Server Action read the same schema. The amount is a decimal string the platform
 * takes at up to 17 integer digits and 6 decimals; a negative one is refused before any call.
 */

/** A decimal with no sign: the platform's own pattern (`AuthorityLimitApiDtos`). */
export const AMOUNT_PATTERN = /^\d{1,17}(\.\d{1,6})?$/;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const REQUIRED = 'Choose one.';

/** The fields as the form holds them: dates ISO (from `type="date"`), ids empty when unchosen. */
const formFields = z.object({
  subjectType: z.enum(AUTHORITY_SUBJECT_TYPES, { error: 'Choose a role or a person.' }),
  roleId: z.string(),
  userId: z.string(),
  operationClass: z.enum(AUTHORITY_OPERATION_CLASSES, { error: REQUIRED }),
  maxAmount: z
    .string()
    .trim()
    .regex(
      AMOUNT_PATTERN,
      'Enter an amount of zero or more, with up to 17 digits before the point and 6 after it.',
    ),
  effectiveFrom: z.string().regex(ISO_DATE, 'Choose the start date.'),
  effectiveTo: z.string(),
});

export type AuthorityLimitFormValues = z.infer<typeof formFields>;

/** The subject the chosen type names, and only that one (the platform's rule). */
function checkSubject(values: AuthorityLimitFormValues, ctx: z.RefinementCtx): void {
  if (values.subjectType === 'ROLE' && values.roleId === '') {
    ctx.addIssue({ code: 'custom', path: ['roleId'], message: 'Choose a role.' });
  }
  if (values.subjectType === 'USER' && values.userId === '') {
    ctx.addIssue({ code: 'custom', path: ['userId'], message: 'Choose a person.' });
  }
}

/** An end, when given, is on or after the start (ISO dates compare as text). */
function checkWindow(values: AuthorityLimitFormValues, ctx: z.RefinementCtx): void {
  if (values.effectiveTo !== '' && values.effectiveTo < values.effectiveFrom) {
    ctx.addIssue({
      code: 'custom',
      path: ['effectiveTo'],
      message: "The end can't be before the start.",
    });
  }
}

/** The form's schema: what a user can enter, checked before the form submits. */
export const authorityLimitFormSchema = formFields.superRefine((values, ctx) => {
  checkSubject(values, ctx);
  checkWindow(values, ctx);
});

/** The Server Action's input: the form plus the minted key and the institution's currency. */
const proposalFields = formFields.extend({
  idempotencyKey: z.uuid(),
  currencyCode: z.string().regex(/^[A-Z]{3}$/),
});

export const authorityLimitProposalSchema = proposalFields.superRefine((values, ctx) => {
  checkSubject(values, ctx);
  checkWindow(values, ctx);
});

export type AuthorityLimitProposal = z.infer<typeof authorityLimitProposalSchema>;

/** The wire body: snake_case, the other subject and an open end sent as null, dates `dd-MM-yyyy`. */
export function proposalBody(values: AuthorityLimitProposal) {
  return {
    subject_type: values.subjectType,
    role_id: values.subjectType === 'ROLE' ? values.roleId : null,
    user_id: values.subjectType === 'USER' ? values.userId : null,
    operation_class: values.operationClass,
    currency_code: values.currencyCode,
    max_amount: values.maxAmount,
    effective_from: toWireDate(values.effectiveFrom),
    effective_to: values.effectiveTo === '' ? null : toWireDate(values.effectiveTo),
  };
}
