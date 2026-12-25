import { z } from 'zod';

/** The platform keeps a code in capitals and without spaces, so the form sends it that way. */
const asCode = (value: string) => value.replace(/\s+/g, '').toUpperCase();

const CODE = /^(?=.*[A-Z0-9])[A-Z0-9/.-]+$/;
const CODE_PROBLEM = "Use letters, digits, '/', '.' and '-', with at least one letter or digit.";
export const CODE_MAX = 40;
export const NAME_MAX = 200;

const name = z
  .string()
  .trim()
  .min(1, "Enter the employer's name.")
  .max(NAME_MAX, `Keep the name to ${NAME_MAX} characters.`);

/** A code that can be left out: a check-off code, and a member's payroll number. */
export const optionalCode = z
  .string()
  .transform(asCode)
  .pipe(
    z
      .string()
      .max(CODE_MAX, `Keep the code to ${CODE_MAX} characters.`)
      .refine((value) => value === '' || CODE.test(value), CODE_PROBLEM),
  );

/** A change of an employer: its code is not among the fields, because it never changes. */
export const changeFormSchema = z.object({ name, checkOffCode: optionalCode });
export type ChangeFormValues = z.input<typeof changeFormSchema>;

export const registerFormSchema = z.object({
  code: z
    .string()
    .transform(asCode)
    .pipe(
      z
        .string()
        .min(1, { error: "Enter the employer's code.", abort: true })
        .max(CODE_MAX, `Keep the code to ${CODE_MAX} characters.`)
        .regex(CODE, CODE_PROBLEM),
    ),
  name,
  checkOffCode: optionalCode,
});
export type RegisterFormValues = z.input<typeof registerFormSchema>;

/** The wire's name and check-off code. A check-off code left out means none. */
export const employerWire = (values: z.output<typeof changeFormSchema>) => ({
  name: values.name,
  ...(values.checkOffCode ? { check_off_code: values.checkOffCode } : {}),
});
