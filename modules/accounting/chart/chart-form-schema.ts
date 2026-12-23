import { z } from 'zod';
import {
  BALANCE_WATCH_KINDS,
  ACCOUNT_CLASSES,
  ACCOUNT_USAGES,
  CONTROL_SUBLEDGER_KINDS,
  DESIGNATIONS,
  type ReferenceTable,
} from '@/modules/accounting/reference-data';
import { UUID_PATTERN } from '@/lib/api/wire';

/** A value of a reference table, or blank for "none" (a form's empty select). */
const optionalFrom = (table: ReferenceTable, message: string) =>
  z
    .string()
    .refine((value) => value === '' || table.some((entry) => entry.value === value), message);

const requiredFrom = (table: ReferenceTable, message: string) =>
  z
    .string({ error: message })
    .refine((value) => table.some((entry) => entry.value === value), message);

/**
 * A checkbox as the browser sends it ('on' when checked, absent otherwise) or as React Hook Form
 * holds it (a boolean). Absent stays undefined: an edit sends only the flags it was given, and a
 * create reads an absent flag as false.
 */
const flag = z
  .union([z.boolean(), z.enum(['true', 'on', 'false'])])
  .transform((value) => value === true || value === 'true' || value === 'on')
  .optional();

const CURRENCY_MESSAGE = 'Use a three-letter currency code, such as USD.';

/** A currency as typed: trimmed and upper-cased first, so 'kes ' is 'KES' before it is checked. */
const typedCurrency = z.string().transform((value) => value.trim().toUpperCase());

/** CreateGlAccountRequest (contract B.3). Blank optional fields are sent as '' and read as none. */
export const accountFormSchema = z.object({
  code: z
    .string({ error: 'Enter a code.' })
    .trim()
    .min(1, 'Enter a code.')
    .max(32, 'Use at most 32 characters.')
    .regex(/^[A-Za-z0-9._-]+$/, 'Use letters, digits, dots, underscores or hyphens.'),
  name: z
    .string({ error: 'Enter a name.' })
    .trim()
    .min(1, 'Enter a name.')
    .max(200, 'Use at most 200 characters.'),
  accountClass: requiredFrom(ACCOUNT_CLASSES, 'Choose an account class.'),
  usage: requiredFrom(ACCOUNT_USAGES, 'Choose a usage.'),
  parentAccountId: z
    .string()
    .refine((value) => value === '' || UUID_PATTERN.test(value), 'Choose a parent account.')
    .optional(),
  description: z.string().trim().max(1000, 'Use at most 1000 characters.').optional(),
  isContraAccount: flag,
  manualPostingAllowed: flag,
  isControlAccount: flag,
  controlSubledgerKind: optionalFrom(
    CONTROL_SUBLEDGER_KINDS,
    'Choose a sub-ledger kind.',
  ).optional(),
  currencyCode: typedCurrency
    .pipe(z.string().refine((value) => value === '' || /^[A-Z]{3}$/.test(value), CURRENCY_MESSAGE))
    .optional(),
  designation: optionalFrom(DESIGNATIONS, 'Choose a designation.').optional(),
  balanceWatch: optionalFrom(BALANCE_WATCH_KINDS, 'Choose what to watch.').optional(),
  isMonetary: flag,
});

export type AccountFormValues = z.infer<typeof accountFormSchema>;

/**
 * The edit form's reference fields keep whatever code the record holds. The platform can add a
 * code this build does not list (a new class, usage or designation), and refusing it here would
 * block saving the other fields; the platform checks the code itself on save. The form shows such
 * a value as its own option, labelled by its code.
 */
const keptCode = z.string();

export const accountEditFormSchema = accountFormSchema.extend({
  accountClass: keptCode.min(1, 'Choose an account class.'),
  usage: keptCode.min(1, 'Choose a usage.'),
  controlSubledgerKind: keptCode.optional(),
  designation: keptCode.optional(),
  balanceWatch: keptCode.optional(),
});

/**
 * PATCH /gl-accounts/{id} (contract B.3): every field optional, and a field is sent only when the
 * form sends it. The class and the contra flag are not amendable, so they are not in this schema.
 * A currency cannot be cleared (the platform refuses it), so a blank one is refused here.
 */
export const accountEditSchema = accountEditFormSchema
  .omit({ accountClass: true, isContraAccount: true })
  .partial()
  .extend({
    currencyCode: typedCurrency.pipe(z.string().regex(/^[A-Z]{3}$/, CURRENCY_MESSAGE)).optional(),
  });
