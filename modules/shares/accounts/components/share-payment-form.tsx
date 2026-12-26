'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { DescriptionList } from '@/components/data-display/description-list';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftPicker,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { afterPayment } from '../payment-rules';
import { sharePaymentSchema, type SharePaymentValues } from '../payment-schemas';
import { recordSharePayment } from '../share-account-actions';

const LABELS = {
  productId: 'Share product',
  amount: 'Amount',
  receiptNumber: 'Receipt number',
} as const;

interface SharePaymentFormProps {
  memberId: string;
  options: readonly {
    productId: string;
    name: string;
    currencyCode: string;
    paid: string | null;
    price?: string;
  }[];
  /** The product the page was opened on, where the member can pay for it. */
  productId: string | undefined;
  branchName: string;
  /** Says which products are missing from the choice. */
  productNote: string | null;
  cancelHref: string;
  contextOrganisationId: string;
}

/** A member pays for shares. It posts at once, so the form says what it leaves before it is sent. */
export function SharePaymentForm({
  memberId,
  options,
  productId,
  branchName,
  productNote,
  cancelHref,
  contextOrganisationId,
}: SharePaymentFormProps) {
  const only = options.length === 1 ? options[0]?.productId : undefined;
  const form = useForm<SharePaymentValues>({
    resolver: zodResolver(sharePaymentSchema),
    defaultValues: { productId: productId ?? only ?? '', amount: '', receiptNumber: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: recordSharePayment,
    labels: LABELS,
    sent: { memberId },
    contextOrganisationId,
  });
  const [chosen, amount] = useWatch({ control, name: ['productId', 'amount'] });
  const option = options.find((candidate) => candidate.productId === chosen);
  const after = option ? afterPayment(option, amount) : null;
  return (
    <DraftForm state={state} submitLabel="Record payment" cancelHref={cancelHref}>
      <Alert severity="info" role="note">
        The payment is posted straight away, in {branchName}. It needs no second person.
      </Alert>
      <DraftPicker
        control={control}
        name="productId"
        label={LABELS.productId}
        required
        options={options.map((candidate) => ({
          value: candidate.productId,
          label: candidate.name,
        }))}
        help={productNote ?? undefined}
      />
      <DraftTextField
        control={control}
        name="amount"
        label={option ? `${LABELS.amount} (${option.currencyCode})` : LABELS.amount}
        required
        maxLength={24}
      />
      <DraftTextField
        control={control}
        name="receiptNumber"
        label={LABELS.receiptNumber}
        required
        maxLength={60}
        help="Each receipt number can be used once."
      />
      {option?.paid === null && (
        <Alert severity="warning" role="note">
          No account for these shares is kept at a branch you can view. If the member already has
          one at another branch, this payment is refused and has to be recorded there.
        </Alert>
      )}
      {after && (
        <Box component="section" aria-label="After this payment">
          <Typography variant="subtitle1" component="h3" sx={{ mb: 2 }}>
            After this payment
          </Typography>
          <DescriptionList items={after} />
        </Box>
      )}
    </DraftForm>
  );
}
