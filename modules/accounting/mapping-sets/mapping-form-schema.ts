import { z } from 'zod';
import { UUID_PATTERN } from '@/lib/api/wire';
import { ACCOUNT_ROLES } from './account-roles';

const CODE_MESSAGE =
  'Use capital letters, digits, dots, underscores or hyphens, starting with a letter or digit.';
const NO_ACCOUNT = 'Choose an account for at least one role.';

const ROLE_VALUES = ACCOUNT_ROLES.map((role) => role.value);
const optionalAccount = z.string().regex(UUID_PATTERN, 'Choose an account.').or(z.literal(''));

export const mappingSetFields = {
  code: z
    .string()
    .trim()
    .min(1, 'Give a code.')
    .max(64, 'Keep the code to 64 characters.')
    .regex(/^[A-Z0-9][A-Z0-9_.-]*$/, CODE_MESSAGE),
  name: z.string().trim().min(1, 'Give a name.').max(200, 'Keep the name to 200 characters.'),
  description: z.string().trim().max(1000, 'Keep the description to 1,000 characters.'),
};

/** The form: one account, or none, for each of the 18 roles. */
export const mappingSetFormSchema = z
  .object({ ...mappingSetFields, accounts: z.record(z.string(), optionalAccount) })
  .refine((values) => Object.values(values.accounts).some((id) => id !== ''), {
    path: ['accounts'],
    error: NO_ACCOUNT,
  });

export type MappingSetFormValues = z.infer<typeof mappingSetFormSchema>;

/** The chosen accounts as the form sends them: JSON of `{role: account id}`, blanks left out. */
export const chosenAccountsSchema = z
  .string()
  .transform((text, ctx) => {
    try {
      return JSON.parse(text) as unknown;
    } catch {
      ctx.addIssue({ code: 'custom', message: NO_ACCOUNT });
      return z.NEVER;
    }
  })
  .pipe(
    z
      .partialRecord(z.enum(ROLE_VALUES), z.string().regex(UUID_PATTERN))
      .refine((chosen) => Object.keys(chosen).length > 0, NO_ACCOUNT),
  );

/** `mappings` on the wire, in the platform's role order. */
export function mappingsBody(chosen: z.output<typeof chosenAccountsSchema>) {
  return ACCOUNT_ROLES.flatMap((role) => {
    const accountId = chosen[role.value];
    return accountId === undefined ? [] : [{ account_role: role.value, account_id: accountId }];
  });
}
