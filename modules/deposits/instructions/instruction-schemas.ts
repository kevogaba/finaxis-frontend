import { z } from 'zod';
import { isPositiveAmount } from '@/lib/accounting/money';
import { toWireDate } from '@/lib/accounting/wire-date';
import { amountProblem } from '../accounts/deposit-account-schemas';
import { OWED } from '../transfers/transfer-rules';
import { FREQUENCIES, INSTRUCTION_KINDS, INSTRUCTION_TARGETS } from './instruction-contract';

/** The two steps of a new instruction. Read by the form and, less strictly, by its Server Action. */

export const RETRIES = ['0', '1', '2', '3', '4', '5'] as const;
/** Nothing in particular: the by-laws say what is paid first. */
export const IN_ORDER = 'ALL';

const isoDay = z.union([z.iso.date(), z.literal('')]);
const shape = {
  kind: z.enum(INSTRUCTION_KINDS),
  amount: z.string().trim(),
  target: z.union([z.enum(INSTRUCTION_TARGETS), z.literal('')]),
  to: z.union([z.uuid(), z.literal('')]),
  owed: z.enum([...OWED, IN_ORDER]),
  signedBy: z.array(z.uuid()).max(50),
  frequency: z.enum(FREQUENCIES),
  startsOn: isoDay,
  endsOn: isoDay,
  retries: z.enum(RETRIES),
};
export const sentInstructionSchema = z.object({
  ...shape,
  amount: z
    .string()
    .trim()
    .regex(/^\d{1,17}(\.\d{1,6})?$/, 'Enter an amount, such as 1500.'),
  target: z.enum(INSTRUCTION_TARGETS),
  startsOn: z.iso.date(),
});
export type InstructionValues = z.output<z.ZodObject<typeof shape>>;
export const EMPTY_INSTRUCTION: InstructionValues = {
  ...{ kind: 'FIXED_AMOUNT', amount: '', target: '', to: '', owed: IN_ORDER, signedBy: [] },
  ...{ frequency: 'MONTHLY', startsOn: '', endsOn: '', retries: '3' },
};

export interface InstructionLimits {
  currencyCode: string;
  /** `null` for an individual, who signs alone. */
  requiredSignatories: number | null;
  /** ISO. The first day is after it. */
  today: string;
}

export const instructionFormSchema = ({
  currencyCode,
  requiredSignatories,
  today,
}: InstructionLimits) =>
  z.object(shape).superRefine((values, context) => {
    const refuse = (path: keyof typeof shape, message: string) => {
      context.addIssue({ code: 'custom', path: [path], message });
    };
    const problem = amountProblem(values.amount, currencyCode);
    if (problem) refuse('amount', problem);
    else if (!isPositiveAmount(values.amount)) refuse('amount', 'Enter an amount above zero.');
    if (values.target === '') refuse('target', 'Choose where the money goes.');
    if (values.target === 'DEPOSIT_ACCOUNT' && values.to === '')
      refuse('to', 'Choose the account.');
    if (
      values.target === 'PAYOUT' &&
      requiredSignatories !== null &&
      values.signedBy.length < requiredSignatories
    ) {
      refuse(
        'signedBy',
        requiredSignatories === 1
          ? 'Tick who signed.'
          : `Tick at least ${String(requiredSignatories)} of them.`,
      );
    }
    if (values.startsOn === '') refuse('startsOn', 'Enter the first day.');
    else if (values.startsOn <= today) refuse('startsOn', 'Choose a day after today.');
    if (values.endsOn !== '' && values.endsOn < values.startsOn) {
      refuse('endsOn', 'The last day can’t be before the first.');
    }
  });

export const instructionBody = (values: z.output<typeof sentInstructionSchema>) => ({
  kind: values.kind,
  amount: values.amount,
  target: {
    type: values.target,
    account_id: values.target === 'DEPOSIT_ACCOUNT' ? values.to : null,
    obligation: values.target === 'OBLIGATION' && values.owed !== IN_ORDER ? values.owed : null,
    signed_by: values.target === 'PAYOUT' ? values.signedBy : [],
  },
  frequency: values.frequency,
  starts_on: toWireDate(values.startsOn),
  ends_on: values.endsOn === '' ? null : toWireDate(values.endsOn),
  retries: Number(values.retries),
});
