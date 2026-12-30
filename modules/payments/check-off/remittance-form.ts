import { z } from 'zod';
import { compareAmounts, subtractAmounts } from '@/lib/accounting/money';
import { UUID_PATTERN } from '@/lib/api/wire';
import { dataFile } from '../statements/statement-form';
import { DIFFERENCES } from './remittance-contract';

export const importFormSchema = z.object({
  layoutId: z.string().regex(UUID_PATTERN, 'Choose the layout of their file.'),
  file: dataFile(
    'Choose the file the employer sent.',
    'This file is larger than 10 MB. Ask the employer for it without the columns nobody needs.',
  ),
});
export type ImportFormValues = z.input<typeof importFormSchema>;

export interface UnpaidPerson {
  payrollNumber: string;
  /** Left out where all that was deducted stays unpaid. */
  amount?: string;
}

/** The platform takes 1 MiB, which is room for some 14,000 people. */
const MAX_LIST = 900_000;
export const TOO_MANY_PEOPLE =
  'This is more than about 14,000 people. Ask the employer for a file that says only what it paid, and import that instead.';

/** Reads "payroll number, amount" from each line, however a spreadsheet separates them. A first line
 * of headings, two cells of words without a digit, is left out. */
export function readPeopleList(text: string): { people: UnpaidPerson[]; problem: string | null } {
  const people: UnpaidPerson[] = [];
  const seen = new Set<string>();
  let problem: string | null = null;
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const [number = '', ...rest] = line.replaceAll('"', '').split(/[\t;,]/);
    const payrollNumber = number.trim();
    // As the platform compares them: neither spaces nor the case count.
    const key = payrollNumber.replace(/\s/g, '').toUpperCase();
    const amount = rest.join(',').replace(/[\s,;]/g, '');
    if (payrollNumber === '' && amount === '') continue;
    const said = `Line ${String(index + 1)}`;
    const valid = amount === '' || /^\d{1,15}(\.\d{1,4})?$/.test(amount);
    if (!valid && index === 0 && !/\d/.test(line)) continue;
    if (payrollNumber === '') problem ??= `${said} has no payroll number.`;
    else if (!valid || (amount !== '' && compareAmounts(amount, '0') === 0)) {
      problem ??= `The amount on line ${String(index + 1)} can’t be read.`;
    } else if (seen.has(key)) {
      problem ??= `${said} names somebody who is on the list already.`;
    } else {
      seen.add(key);
      people.push({ payrollNumber, ...(amount && { amount }) });
    }
  }
  if (problem === null && JSON.stringify(people).length > MAX_LIST) problem = TOO_MANY_PEOPLE;
  return { people, problem };
}

const NOBODY = 'Choose a result above, or list the people whose money didn’t come.';

export const joinFormSchema = z.object({
  receiptId: z.string().regex(UUID_PATTERN, 'Choose the payment.'),
  /** Everybody with one of these results stays unpaid. */
  results: z.array(z.enum(DIFFERENCES)),
  /** One person on each line. Read only where the payment is short: otherwise nobody sees the field. */
  people: z.string(),
});
export type JoinFormValues = z.infer<typeof joinFormSchema>;

function checkPeople({ people }: JoinFormValues, context: z.RefinementCtx) {
  const { problem } = readPeopleList(people);
  if (problem) context.addIssue({ code: 'custom', path: ['people'], message: problem });
}
/** What is sent for a payment that doesn't cover the file. */
export const shortJoinSchema = joinFormSchema.superRefine(checkPeople);

/** What the file says beyond the payment; below zero when the payment is more. */
export const gapOf = (fileAmount: string, paid: string): string =>
  subtractAmounts(fileAmount, paid);

/** The same for a payment that may leave somebody unpaid. `paidOf` is what each payment brought. */
export const joinSchemaFor = (fileAmount: string, paidOf: ReadonlyMap<string, string>) =>
  joinFormSchema.superRefine((values, context) => {
    const { receiptId, results, people } = values;
    const paid = paidOf.get(receiptId);
    if (paid === undefined) return;
    const order = compareAmounts(fileAmount, paid);
    if (order < 0) {
      context.addIssue({
        code: 'custom',
        path: ['receiptId'],
        message:
          'This payment is more than the file says. Ask the employer for a file of all of it, or choose another payment.',
      });
    }
    if (order > 0) checkPeople(values, context);
    if (order > 0 && results.length === 0 && people.trim() === '') {
      context.addIssue({ code: 'custom', path: ['people'], message: NOBODY });
    }
  });

/** The request; a payment that `covers` the file leaves nobody unpaid, whatever was typed before. */
export const joinBody = ({ receiptId, results, people }: JoinFormValues, covers: boolean) => ({
  receipt_id: receiptId,
  unpaid: covers
    ? []
    : readPeopleList(people).people.map(({ payrollNumber, amount }) => ({
        payroll_number: payrollNumber,
        ...(amount !== undefined && { amount }),
      })),
  unpaid_variances: covers ? [] : results,
});
