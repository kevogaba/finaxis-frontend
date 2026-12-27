import { z } from 'zod';
import { isoToBusinessDate } from '@/lib/business-date';
import { uuidSchema } from '@/lib/api/wire';
import { optionalCode } from '../employers/employer-schemas';
import type { Employment } from '../record/member-record-contract';
import { dateProblem, isoOf, present } from './application-schemas';

/** The most employments one member holds (`ReplaceMemberEmploymentsRequest`). */
export const MAX_EMPLOYMENTS = 20;

const wireSchema = z.strictObject({
  employer_id: uuidSchema,
  payroll_number: z.string().optional(),
  from_date: z.string(),
  to_date: z.string().optional(),
});
export type EmploymentWire = z.infer<typeof wireSchema>;

export const employmentFormSchema = z
  .object({
    employerId: z
      .string()
      .refine((value) => uuidSchema.safeParse(value).success, 'Choose an employer.'),
    payrollNumber: optionalCode,
    /** Takes the number on record off, where the form shows no more than part of it. */
    removesPayrollNumber: z.boolean().optional(),
    fromDate: z.string(),
    toDate: z.string(),
    /** The member's other employments as they were read: the platform replaces them all together. */
    others: z.array(wireSchema).max(MAX_EMPLOYMENTS - 1),
  })
  .superRefine(({ fromDate, toDate }, context) => {
    const say = (path: string, message: string) => {
      context.addIssue({ code: 'custom', path: [path], message });
    };
    const from = fromDate === '' ? 'Enter the first day.' : dateProblem(fromDate);
    if (from) say('fromDate', from);
    const to = toDate === '' ? null : dateProblem(toDate);
    if (to) say('toDate', to);
    else if (!from && toDate !== '' && toDate < fromDate) {
      say('toDate', "The last day can't be before the first.");
    }
  });
export type EmploymentFormValues = z.input<typeof employmentFormSchema>;

const wireOf = (employment: Employment): EmploymentWire => ({
  employer_id: employment.employerId,
  from_date: employment.fromDate,
  ...present({ payroll_number: employment.payrollNumber, to_date: employment.toDate }),
});

/** Everything recorded but one employment, as it is stored. */
export const storedEmploymentsWire = (stored: readonly Employment[], without?: string) =>
  stored.filter(({ id }) => id !== without).map(wireOf);

/** The form of one employment, or of a new one. */
export function employmentDefaults(
  stored: readonly Employment[],
  employment?: Employment,
): EmploymentFormValues {
  return {
    employerId: employment?.employerId ?? '',
    payrollNumber: employment?.payrollNumber ?? '',
    fromDate: isoOf(employment?.fromDate ?? null),
    toDate: isoOf(employment?.toDate ?? null),
    others: storedEmploymentsWire(stored, employment?.id),
  };
}

export const employmentsWire = (values: z.output<typeof employmentFormSchema>) => [
  ...values.others,
  present({
    employer_id: values.employerId,
    payroll_number: values.payrollNumber,
    from_date: isoToBusinessDate(values.fromDate),
    to_date: isoToBusinessDate(values.toDate),
  }),
];

export const noRoomForEmployment = (stored: readonly Employment[]): string | null =>
  stored.length >= MAX_EMPLOYMENTS
    ? `At most ${String(MAX_EMPLOYMENTS)} employments can be recorded. Remove one to add another.`
    : null;
