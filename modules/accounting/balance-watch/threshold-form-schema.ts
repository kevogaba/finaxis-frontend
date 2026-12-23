import { z } from 'zod';
import { BALANCE_WATCH_KINDS } from '../reference-data';

/** `ProposeBalanceWatchThresholdRequest`: zero is allowed, a sign or a separator is not. */
const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;

export const proposeThresholdSchema = z.object({
  watchKind: z
    .string()
    .refine(
      (value) => BALANCE_WATCH_KINDS.some((kind) => kind.value === value),
      'Choose what the threshold is for.',
    ),
  amount: z
    .string()
    .trim()
    .regex(AMOUNT, 'Give an amount of zero or more, such as 5000 or 5000.50.'),
});

export type ProposeThresholdValues = z.input<typeof proposeThresholdSchema>;
