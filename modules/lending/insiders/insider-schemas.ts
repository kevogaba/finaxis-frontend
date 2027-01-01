import { z } from 'zod';
import { toWireDate } from '@/lib/accounting/wire-date';
import { CAPACITIES, RELATIONSHIPS } from './insider-contract';

/** The form of a new entry, read by the form and by its Server Action (`LoanInsiderRules`). */

export const MEMBER_NUMBER_MAX = 100;
const tooLong = `Keep this to ${MEMBER_NUMBER_MAX} characters.`;

export const insiderFormSchema = z
  .object({
    memberNumber: z
      .string()
      .trim()
      .min(1, "Enter the member's number.")
      .max(MEMBER_NUMBER_MAX, tooLong),
    capacity: z
      .enum([...CAPACITIES, ''])
      .refine((value): boolean => value !== '', 'Choose why this person is an insider.'),
    relatedNumber: z.string().trim().max(MEMBER_NUMBER_MAX, tooLong),
    relationship: z.enum([...RELATIONSHIPS, '']),
    /** A staff login, or none. */
    userId: z.union([z.uuid(), z.literal('')]),
    effectiveFrom: z.iso.date('Choose the date.'),
  })
  .superRefine(({ capacity, memberNumber, relatedNumber, relationship }, context) => {
    if (capacity !== 'RELATED') return;
    const report = (path: string, message: string) => {
      context.addIssue({ code: 'custom', path: [path], message });
    };
    if (relatedNumber === '') report('relatedNumber', "Enter the insider's member number.");
    else if (relatedNumber.toUpperCase() === memberNumber.toUpperCase()) {
      report('relatedNumber', 'This is the same member. Enter the insider they are related to.');
    }
    if (relationship === '') report('relationship', 'Choose how they are related.');
  });
export type InsiderFormValues = z.output<typeof insiderFormSchema>;

export const NEW_INSIDER: InsiderFormValues = {
  memberNumber: '',
  capacity: '',
  relatedNumber: '',
  relationship: '',
  userId: '',
  effectiveFrom: '',
};

/** What the form says, with the members its numbers stand for. */
export const insiderBody = (
  { capacity, relationship, userId, effectiveFrom }: InsiderFormValues,
  memberId: string,
  relatedToId: string | null,
) => ({
  member_id: memberId,
  capacity,
  ...(relatedToId === null ? {} : { related_to_member_id: relatedToId, relationship }),
  ...(userId === '' ? {} : { user_account_id: userId }),
  effective_from: toWireDate(effectiveFrom),
});
