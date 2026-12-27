import { z } from 'zod';
import { isoToBusinessDate } from '@/lib/business-date';
import { dateProblem } from '../applications/application-schemas';
import { REQUEST_KINDS } from './request-rules';

const optionalDate = z.string().superRefine((value, context) => {
  const problem = value === '' ? null : dateProblem(value);
  if (problem) context.addIssue({ code: 'custom', message: problem });
});

export const requestFormSchema = z
  .object({
    kind: z
      .string()
      .refine(
        (value) => REQUEST_KINDS.some((kind) => kind === value),
        'Choose what the member asks for.',
      ),
    receivedOn: optionalDate,
    dueOn: optionalDate,
  })
  .refine(({ receivedOn, dueOn }) => !receivedOn || !dueOn || dueOn >= receivedOn, {
    path: ['dueOn'],
    error: 'The due date is before the day the request came in.',
  });
export type RequestFormValues = z.input<typeof requestFormSchema>;

/** Where the regulations give no period, the officer states the date. */
export const datedRequestFormSchema = requestFormSchema.refine(({ dueOn }) => dueOn !== '', {
  path: ['dueOn'],
  error: 'Enter the last day to answer.',
});

/** A date left out is the platform's to set: today's, or the one the regulations give. */
export const requestWire = (values: z.output<typeof requestFormSchema>) => ({
  kind: values.kind,
  ...(values.receivedOn && { received_on: isoToBusinessDate(values.receivedOn) }),
  ...(values.dueOn && { due_on: isoToBusinessDate(values.dueOn) }),
});
