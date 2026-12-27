import { z } from 'zod';
import {
  compareAmounts,
  currencyFractionDigits,
  fractionDigitsOf,
  trimTrailingZeros,
} from '@/lib/accounting/money';
import { UUID_PATTERN } from '@/lib/api/wire';
import { ACCOUNT_KINDS, type SettlementAccount } from './settlement-account-contract';

/** The two forms' rules, read by the form and by its Server Action (platform
 * `SettlementAccountChecks`). */

export const NAME_MAX = 200;
export const CODE_MAX = 40;
export const PROVIDER_MAX = 40;
export const NUMBER_MAX = 34;

const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;

function limitProblem(value: string, currencyCode: string): string | null {
  if (value === '') return null;
  if (!AMOUNT.test(value)) return 'Enter an amount, such as 50000.';
  const digits = currencyFractionDigits(currencyCode);
  if (fractionDigitsOf(trimTrailingZeros(value)) <= digits) return null;
  return digits === 0
    ? `${currencyCode} has no decimals. Enter a whole amount.`
    : `Use at most ${digits} decimals for ${currencyCode}.`;
}

/** A limit as typed, once it is an amount the form takes; `null` while it isn't, or is empty. */
export function enteredLimit(value: string, currencyCode: string): string | null {
  const amount = value.trim();
  return amount !== '' && limitProblem(amount, currencyCode) === null ? amount : null;
}

/** The parts of an account that may change while it is in use. */
const settingsShape = (currencyCode: string) => {
  const limit = z
    .string()
    .trim()
    .superRefine((value, context) => {
      const message = limitProblem(value, currencyCode);
      if (message !== null) context.addIssue({ code: 'custom', message });
    });
  const layout = z.string().regex(new RegExp(`^$|${UUID_PATTERN.source}`, 'i'), 'Choose a layout.');
  return {
    name: z
      .string()
      .trim()
      .min(1, "Enter the account's name.")
      .max(NAME_MAX, `Keep the name to ${NAME_MAX} characters.`),
    statementLayoutId: layout,
    statementExpected: z.enum(['true', 'false'], 'Choose Yes or No.'),
    payoutLayoutId: layout,
    floatMinimum: limit,
    floatMaximum: limit,
  };
};

interface Settings {
  statementLayoutId: string;
  statementExpected: 'true' | 'false';
  floatMinimum: string;
  floatMaximum: string;
}

/** What only the settings together can say. */
function checkSettings(values: Settings, context: z.RefinementCtx): void {
  if (values.statementExpected === 'true' && values.statementLayoutId === '') {
    context.addIssue({
      code: 'custom',
      path: ['statementLayoutId'],
      message: 'Choose the layout of the statements you expect.',
    });
  }
  const { floatMinimum: least, floatMaximum: most } = values;
  if (AMOUNT.test(least) && AMOUNT.test(most) && compareAmounts(most, least) < 0) {
    context.addIssue({
      code: 'custom',
      path: ['floatMaximum'],
      message: "The most to keep can't be less than the least.",
    });
  }
}

export const settingsFormSchema = (currencyCode: string) =>
  z.object(settingsShape(currencyCode)).superRefine(checkSettings);
type SettingsValues = z.output<ReturnType<typeof settingsFormSchema>>;
export type SettingsFormValues = Record<keyof SettingsValues, string>;

export const accountFormSchema = (currencyCode: string) =>
  z
    .object({
      ...settingsShape(currencyCode),
      code: z
        .string()
        .transform((value) => value.trim().toUpperCase())
        .pipe(
          z
            .string()
            .min(1, { error: "Enter the account's code.", abort: true })
            .max(CODE_MAX, `Keep the code to ${CODE_MAX} characters.`)
            .regex(
              /^[A-Z][A-Z0-9_]*$/,
              'Start with a letter, then use letters, digits and _ only.',
            ),
        ),
      kind: z.enum(ACCOUNT_KINDS, 'Choose what kind of account it is.'),
      branchId: z.string().regex(UUID_PATTERN, 'Choose a branch.'),
      providerCode: z.string().trim().max(PROVIDER_MAX, `Keep it to ${PROVIDER_MAX} characters.`),
      accountNumber: z
        .string()
        .trim()
        .regex(
          /^$|^[A-Za-z0-9][A-Za-z0-9 /-]{2,32}[A-Za-z0-9]$/,
          'Use 4 to 34 letters and digits, with spaces, - or / between them.',
        ),
      mappingSetId: z.string().regex(UUID_PATTERN, 'Choose the account mapping set.'),
    })
    .superRefine(checkSettings);
type AccountValues = z.output<ReturnType<typeof accountFormSchema>>;
/** What the form holds while it is filled in: a choice not made yet is ''. */
export type AccountFormValues = Record<keyof AccountValues, string>;

export const ACCOUNT_DEFAULTS: AccountFormValues = {
  name: '',
  code: '',
  kind: '',
  branchId: '',
  providerCode: '',
  accountNumber: '',
  mappingSetId: '',
  statementLayoutId: '',
  statementExpected: 'false',
  payoutLayoutId: '',
  floatMinimum: '',
  floatMaximum: '',
};

export const settingsDefaults = (account: SettlementAccount): SettingsFormValues => ({
  name: account.name,
  statementLayoutId: account.statementLayoutId ?? '',
  statementExpected: String(account.statementExpected),
  payoutLayoutId: account.payoutLayoutId ?? '',
  floatMinimum: trimTrailingZeros(account.floatMinimum ?? ''),
  floatMaximum: trimTrailingZeros(account.floatMaximum ?? ''),
});

/** The wire's settings. All are replaced together, so one left out is cleared. */
export const settingsBody = (values: SettingsValues) => ({
  name: values.name,
  statement_expected: values.statementExpected === 'true',
  statement_profile_id: values.statementLayoutId || null,
  payout_profile_id: values.payoutLayoutId || null,
  float_minimum: values.floatMinimum || null,
  float_maximum: values.floatMaximum || null,
});

export const accountBody = (values: AccountValues) => ({
  ...settingsBody(values),
  code: values.code,
  kind: values.kind,
  branch_id: values.branchId,
  provider_code: values.providerCode || null,
  account_number: values.accountNumber || null,
  mapping_set_id: values.mappingSetId,
});
