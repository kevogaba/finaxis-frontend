import { z } from 'zod';
import { uuidSchema } from '@/lib/api/wire';
import type { MemberSignatories, Signatory } from '../record/signatories-contract';
import { MANDATE_RULES } from '../record/signatories-rules';
import { requiredText } from './application-schemas';

/** The most signatories one member has (`ReplaceMemberSignatoriesRequest`). */
export const MAX_SIGNATORIES = 50;

const wireSchema = z.strictObject({ member_id: uuidSchema, role: z.string() });
export type SignatoryWire = z.infer<typeof wireSchema>;

/** A plain string, so that a form opens on a rule this app doesn't know. */
const mandateRule = z
  .string()
  .refine((rule) => MANDATE_RULES.some((known) => known === rule), 'Choose who has to sign.');

export const signatoryFormSchema = z
  .object({
    mandateRule,
    memberId: z
      .string()
      .refine((value) => uuidSchema.safeParse(value).success, 'Find the person and choose them.'),
    role: requiredText(60, 'Enter their role.'),
    /** The other signatories as they were read: the platform replaces them all together. */
    others: z.array(wireSchema).max(MAX_SIGNATORIES - 1),
  })
  .superRefine(({ memberId, others }, context) => {
    if (others.some((other) => other.member_id === memberId)) {
      context.addIssue({
        code: 'custom',
        path: ['memberId'],
        message: 'This person is already a signatory. Choose somebody else.',
      });
    }
  });
export type SignatoryFormValues = z.input<typeof signatoryFormSchema>;

export const mandateFormSchema = z.object({
  mandateRule,
  others: z.array(wireSchema).max(MAX_SIGNATORIES),
});
export type MandateFormValues = z.input<typeof mandateFormSchema>;

/** Everybody recorded but one, as they are stored. */
export const storedSignatoriesWire = (
  stored: readonly Signatory[],
  without?: string,
): SignatoryWire[] =>
  stored
    .filter(({ memberId }) => memberId !== without)
    .map(({ memberId, role }) => ({ member_id: memberId, role }));

/** The form of one signatory, or of a new one. */
export const signatoryDefaults = (
  set: Pick<MemberSignatories, 'mandateRule' | 'signatories'>,
  signatory?: Signatory,
): SignatoryFormValues => ({
  mandateRule: set.mandateRule ?? '',
  memberId: signatory?.memberId ?? '',
  role: signatory?.role ?? '',
  others: storedSignatoriesWire(set.signatories, signatory?.memberId),
});

export const signatoriesWire = ({
  mandateRule: rule,
  memberId,
  role,
  others,
}: z.output<typeof signatoryFormSchema>) => ({
  mandate_rule: rule,
  signatories: [...others, { member_id: memberId, role }],
});

export const noRoomForSignatory = (stored: readonly Signatory[]): string | null =>
  stored.length >= MAX_SIGNATORIES
    ? `An application holds at most ${String(MAX_SIGNATORIES)} signatories. Remove one to add another.`
    : null;
