import { z } from 'zod';
import { UUID_PATTERN } from '@/lib/api/wire';
import { CLAIM_KINDS } from './unidentified-contract';

/** What saying whose money it is asks, read by the form and by its Server Action. */

export const REFUND_REFERENCE_MAX = 100;
export const REASON_MAX = 500;

export const claimFormSchema = z
  .object({
    kind: z.union([z.literal(''), z.enum(CLAIM_KINDS)]),
    memberNumber: z.string().trim().max(100, 'Keep this to 100 characters.'),
    employerId: z.string(),
    refundReference: z
      .string()
      .trim()
      .max(REFUND_REFERENCE_MAX, `Keep this to ${REFUND_REFERENCE_MAX} characters.`),
    reason: z
      .string()
      .trim()
      .min(1, 'Say how you know this.')
      .max(REASON_MAX, `Keep this to ${REASON_MAX} characters.`),
  })
  .superRefine(({ kind, memberNumber, employerId, refundReference }, context) => {
    const refuse = (path: string, message: string) => {
      context.addIssue({ code: 'custom', path: [path], message });
    };
    if (kind === '') refuse('kind', 'Choose what it is.');
    if (kind === 'IDENTIFY' && memberNumber === '') {
      refuse('memberNumber', "Enter the member's number.");
    }
    if (kind === 'EMPLOYER' && !UUID_PATTERN.test(employerId)) {
      refuse('employerId', 'Choose the employer.');
    }
    if (kind === 'REFUND' && refundReference === '') {
      refuse('refundReference', 'Enter the reference of the money sent back.');
    }
  });
export type ClaimValues = z.input<typeof claimFormSchema>;
