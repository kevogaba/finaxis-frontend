import { z } from 'zod';
import { PREFERRED } from '@/modules/payments/payouts/pay-back-form';
import { PAYOUT_CHANNELS } from '@/modules/payments/payouts/payout-contract';
import { needsNotice, withdrawalProblem } from './withdrawal-rules';
import type { WithdrawalOutlook } from './withdrawal-contract';

/** The forms that take savings out, read by the forms and by their Server Actions. */

/** Who signed for a member that isn't one person. */
export const signedByField = z.array(z.uuid()).max(50);

const paymentShape = {
  channel: z.enum([PREFERRED, ...PAYOUT_CHANNELS], 'Choose how the member is paid.'),
  signedBy: signedByField,
};

export const requireSigners = (
  { signedBy }: { signedBy: readonly string[] },
  required: number | null,
  context: z.RefinementCtx,
) => {
  if (required !== null && signedBy.length < required) {
    context.addIssue({
      code: 'custom',
      path: ['signedBy'],
      message: required === 1 ? 'Tick who signed.' : `Tick at least ${String(required)} of them.`,
    });
  }
};

export const withdrawalFormSchema = (
  outlook: Pick<
    WithdrawalOutlook,
    | 'maximum'
    | 'noticeAbove'
    | 'currencyCode'
    | 'balance'
    | 'available'
    | 'charge'
    | 'requiredSignatories'
  >,
) =>
  z.object({ amount: z.string().trim(), ...paymentShape }).superRefine((values, context) => {
    const problem = withdrawalProblem(values.amount, outlook);
    if (problem) context.addIssue({ code: 'custom', path: ['amount'], message: problem });
    // A notice is given by whoever announces it: signatures come with the payment.
    else if (!needsNotice(outlook, values.amount)) {
      requireSigners(values, outlook.requiredSignatories, context);
    }
  });
export type WithdrawalValues = z.output<ReturnType<typeof withdrawalFormSchema>>;

export const payNoticeSchema = (required: number | null) =>
  z.object(paymentShape).superRefine((values, context) => {
    requireSigners(values, required, context);
  });
export type PayNoticeValues = z.output<ReturnType<typeof payNoticeSchema>>;

/** What the Server Action checks again: the platform knows the limits. */
export const amountField = z
  .string()
  .trim()
  .regex(/^\d{1,17}(\.\d{1,6})?$/, 'Enter an amount, such as 1500.');
export const sentWithdrawalSchema = z.object({
  amount: amountField,
  ...paymentShape,
});
export const sentPaymentSchema = z.object(paymentShape);

export const paymentBody = ({ channel, signedBy }: PayNoticeValues) => ({
  channel: channel === PREFERRED ? null : channel,
  signed_by: signedBy,
});
