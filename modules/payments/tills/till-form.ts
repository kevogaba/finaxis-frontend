import { z } from 'zod';
import { compareAmounts, trimTrailingZeros } from '@/lib/accounting/money';
import { UUID_PATTERN } from '@/lib/api/wire';
import { cashLimitProblem } from '../cash-limit';
import { TILL_KINDS, type Till, type TillKind } from './till-contract';

/** The two forms' rules, read by the form and by its Server Action (platform `TillService`). */

export const NAME_MAX = 200;
export const CODE_MAX = 20;

const settingsShape = {
  name: z
    .string()
    .trim()
    .min(1, 'Enter a name.')
    .max(NAME_MAX, `Keep the name to ${NAME_MAX} characters.`),
  cashLimit: z.string().trim(),
};

/** A teller's till always has a limit; a vault may have none. */
function limitProblem(limit: string, kind: string, currencyCode: string | null): string | null {
  if (limit === '') return kind === 'TILL' ? 'Enter the most cash this till may hold.' : null;
  const problem = cashLimitProblem(limit, currencyCode);
  if (problem !== null) return problem;
  return compareAmounts(limit, '0') > 0 ? null : 'Enter more than 0.';
}

const checkLimit =
  (currencyCode: string | null, kind?: TillKind) =>
  (values: { cashLimit: string; kind?: string }, context: z.RefinementCtx): void => {
    const message = limitProblem(values.cashLimit, kind ?? values.kind ?? '', currencyCode);
    if (message !== null) context.addIssue({ code: 'custom', path: ['cashLimit'], message });
  };

export const tillSettingsSchema = (currencyCode: string | null, kind: TillKind) =>
  z.object(settingsShape).superRefine(checkLimit(currencyCode, kind));
type SettingsValues = z.output<ReturnType<typeof tillSettingsSchema>>;
export type TillSettingsValues = Record<keyof SettingsValues, string>;

export const newTillSchema = (currencyCode: string | null) =>
  z
    .object({
      ...settingsShape,
      kind: z.enum(TILL_KINDS, 'Choose a till or a vault.'),
      branchId: z.string().regex(UUID_PATTERN, 'Choose a branch.'),
      code: z
        .string()
        .transform((value) => value.trim().toUpperCase())
        .pipe(
          z
            .string()
            .min(1, { error: 'Enter a code.', abort: true })
            .max(CODE_MAX, `Keep the code to ${CODE_MAX} characters.`)
            .regex(
              /^[A-Z][A-Z0-9_-]*$/,
              'Start with a letter, then use letters, digits, _ and - only.',
            ),
        ),
    })
    .superRefine(checkLimit(currencyCode));
type NewTillOutput = z.output<ReturnType<typeof newTillSchema>>;
/** What the form holds while it is filled in: a choice not made yet is ''. */
export type NewTillValues = Record<keyof NewTillOutput, string>;

export const NEW_TILL: NewTillValues = {
  kind: '',
  branchId: '',
  name: '',
  code: '',
  cashLimit: '',
};

export const settingsOf = ({ name, cashLimit }: Till): TillSettingsValues => ({
  name,
  cashLimit: trimTrailingZeros(cashLimit ?? ''),
});

/** The wire's settings: a limit left out is cleared. */
export const settingsBody = ({ name, cashLimit }: SettingsValues) => ({
  name,
  cash_limit: cashLimit || null,
});

export const newTillBody = (values: NewTillOutput) => ({
  ...settingsBody(values),
  branch_id: values.branchId,
  code: values.code,
  kind: values.kind,
});
