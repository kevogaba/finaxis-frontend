import { z } from 'zod';
import { UUID_PATTERN } from '@/lib/api/wire';
import { PAYOUT_NUMBER_MAX } from '../payouts/payout-query';
import { RECEIPT_NUMBER_MAX } from '../receipts/receipt-query';
import type { Resolution } from './difference-contract';
import { ANSWERS, type Answer } from './difference-rules';

/** What settling a difference asks, read by the form and by its Server Action. */

export const NOTE_MAX = 500;
/** The platform's entry numbers are longs. */
export const JOURNAL_NUMBER_MAX = 18;

/** The field an answer needs beside the note. */
export const NEEDS = {
  RECEIPT: 'receiptNumber',
  PAYOUT: 'payoutNumber',
  FILE: 'fileId',
  JOURNAL: 'journalNumber',
} as const satisfies Partial<Record<Answer, string>>;

export const RESOLUTION_OF: Record<Answer, Resolution> = {
  RECEIPT: 'MATCHED',
  PAYOUT: 'MATCHED',
  FILE: 'MATCHED',
  JOURNAL: 'JOURNAL_POSTED',
  UNDONE: 'REVERSED',
  CORRECTED: 'PROVIDER_CORRECTED',
  ACCEPTED: 'ACCEPTED',
};

const MISSING = {
  receiptNumber: 'Enter the number of the receipt.',
  payoutNumber: 'Enter the number of the payout.',
  fileId: 'Choose the payment file.',
  journalNumber: 'Enter the number of the journal, in digits.',
} as const;

const isAnswer = (value: string): value is Answer => ANSWERS.some((answer) => answer === value);

export const settleSchema = z
  .object({
    answer: z.string(),
    receiptNumber: z.string().trim().max(RECEIPT_NUMBER_MAX),
    payoutNumber: z.string().trim().max(PAYOUT_NUMBER_MAX),
    fileId: z.string(),
    journalNumber: z.string().trim(),
    note: z
      .string()
      .trim()
      .min(1, 'Say how you know this.')
      .max(NOTE_MAX, `Keep this to ${NOTE_MAX} characters.`),
  })
  .superRefine((values, context) => {
    if (!isAnswer(values.answer)) {
      context.addIssue({ code: 'custom', path: ['answer'], message: 'Choose what it is.' });
      return;
    }
    const field = values.answer in NEEDS ? NEEDS[values.answer as keyof typeof NEEDS] : null;
    if (field === null) return;
    const value = values[field];
    const usable =
      field === 'fileId'
        ? UUID_PATTERN.test(value)
        : field === 'journalNumber'
          ? /^[1-9]\d{0,17}$/.test(value)
          : value !== '';
    if (!usable) context.addIssue({ code: 'custom', path: [field], message: MISSING[field] });
  });
export type SettleValues = z.input<typeof settleSchema>;
