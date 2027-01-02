import { z } from 'zod';
import { requireSigners, signedByField } from '@/modules/deposits/withdrawals/withdrawal-schemas';
import { documentFile } from '@/modules/members/applications/documents-schema';
import { PAYOUT_CHANNELS } from '../loans/loan-contract';

/** What goes with the signed paper. */
export const signingSchema = z.object({
  signedBy: signedByField,
  seen: z.boolean().refine((seen) => seen, 'The signature has to be checked first.'),
});

/** The same with its file, and with as many who signed as the member's mandate asks for. */
export const signingFormSchema = (required: number | null) =>
  signingSchema.extend({ file: documentFile }).superRefine((values, context) => {
    requireSigners(values, required, context);
  });

export const payOutSchema = z.object({
  channel: z.enum(PAYOUT_CHANNELS, 'Choose how the member gets the money.'),
});
