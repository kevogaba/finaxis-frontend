import { sumAmounts } from '@/lib/accounting/money';
import { counterReference } from '../receipts/receipt-rules';
import { paymentSchema, type PaymentValues } from '../receipts/take-cash-form';

/** What the parts give away together; `null` while they give nothing. */
export function givenAway({ parts }: Pick<PaymentValues, 'parts'>): string | null {
  const amounts = parts.map(({ amount }) => amount).filter((amount) => /[1-9]/.test(amount));
  return amounts.length === 0 ? null : sumAmounts(amounts);
}

/** As for any payment, except that something has to be paid: what isn't used simply stays held. */
export const heldPaymentSchema = (
  currencyCode: string,
  held: string,
  accepts: readonly (string | null)[] = [],
) =>
  paymentSchema(currencyCode, held, accepts).superRefine((values, context) => {
    if (givenAway(values) !== null) return;
    context.addIssue({
      code: 'custom',
      path: ['parts', 0, 'amount'],
      message: 'Say what the money pays.',
    });
  });

/** The amount is what the parts take together, so nothing is asked for that nothing takes. */
export const heldPaymentBody = (
  branchId: string,
  values: PaymentValues,
  idempotencyKey: string,
) => ({
  branch_id: branchId,
  amount: givenAway(values) ?? '0',
  reference: counterReference(idempotencyKey),
  ...(values.changed && {
    split: { parts: values.parts.filter(({ amount }) => /[1-9]/.test(amount)), held: '0' },
  }),
});
