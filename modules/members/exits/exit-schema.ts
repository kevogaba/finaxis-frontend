import { z } from 'zod';
import { isoToBusinessDate } from '@/lib/business-date';
import { dateProblem } from '../applications/application-schemas';
import { documentFile } from '../applications/documents-schema';
import { EXIT_KINDS, type ExitKind } from './exit-query';

const reference = z.string().trim().max(100, 'Use 100 characters or fewer.');

export const exitFormSchema = z
  .object({
    kind: z
      .string()
      .refine((value) => EXIT_KINDS.some((kind) => kind === value), 'Choose why they leave.'),
    noticeGivenOn: z.string(),
    resolutionReference: reference,
  })
  .superRefine(({ kind, noticeGivenOn }, context) => {
    const problem =
      kind === 'VOLUNTARY' && noticeGivenOn !== '' ? dateProblem(noticeGivenOn) : null;
    if (problem) {
      context.addIssue({ code: 'custom', path: ['noticeGivenOn'], message: problem });
    }
  });
export type ExitFormValues = z.input<typeof exitFormSchema>;

/** Only what the kind has: the form can hold what was typed before the kind was changed. */
export const exitWire = (values: z.output<typeof exitFormSchema>) => {
  const kind = values.kind as ExitKind;
  return {
    kind,
    ...(kind === 'VOLUNTARY' &&
      values.noticeGivenOn && { notice_given_on: isoToBusinessDate(values.noticeGivenOn) }),
    ...(kind === 'EXPELLED' &&
      values.resolutionReference && { resolution_reference: values.resolutionReference }),
  };
};

export const resolutionFormSchema = z.object({
  resolutionReference: reference.min(1, 'Enter the reference of the resolution.'),
});
export type ResolutionFormValues = z.input<typeof resolutionFormSchema>;

export const exitFileFormSchema = z.object({ file: documentFile });
export type ExitFileValues = z.input<typeof exitFileFormSchema>;
