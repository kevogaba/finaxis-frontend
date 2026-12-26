'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { DescriptionList } from '@/components/data-display/description-list';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { compareAmounts, subtractAmounts } from '@/lib/accounting/money';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { formatShareAmount } from '../../products/share-product-rules';
import { askShareTransfer } from '../request-actions';
import { askTransferSchema, type AskTransferValues } from '../request-schemas';

interface AskTransferFormProps {
  accountId: string;
  toMemberId: string;
  /** What the account holds now. */
  paid: string;
  currencyCode: string;
  /** The person receiving is still an applicant. */
  waitsForAdmission: boolean;
  cancelHref: string;
  contextOrganisationId: string;
}

/** Asks for shares to be moved to the member chosen before it. Nothing moves until it is approved. */
export function AskTransferForm({
  accountId,
  toMemberId,
  paid,
  currencyCode,
  waitsForAdmission,
  cancelHref,
  contextOrganisationId,
}: AskTransferFormProps) {
  const labels = { amount: `Amount (${currencyCode})`, reason: 'Reason' };
  const form = useForm<AskTransferValues>({
    resolver: zodResolver(askTransferSchema),
    defaultValues: { amount: '', reason: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: askShareTransfer,
    labels,
    sent: { accountId, toMemberId },
    contextOrganisationId,
  });
  const typed = askTransferSchema.shape.amount.safeParse(useWatch({ control, name: 'amount' }));
  const left =
    typed.success && compareAmounts(typed.data, paid) <= 0
      ? subtractAmounts(paid, typed.data)
      : null;
  return (
    <DraftForm state={state} submitLabel="Ask for this transfer" cancelHref={cancelHref}>
      <Alert severity="info" role="note">
        Nothing moves until this is approved, with the committee’s minute.
        {waitsForAdmission &&
          ' The person receiving is still an applicant, so they have to be admitted first.'}
      </Alert>
      <DraftTextField
        control={control}
        name="amount"
        label={labels.amount}
        required
        maxLength={24}
        help={`The account holds ${formatShareAmount(paid, currencyCode)}.`}
      />
      <DraftTextField
        control={control}
        name="reason"
        label={labels.reason}
        required
        maxLength={500}
      />
      {left !== null && (
        <Box component="section" aria-label="After this transfer">
          <Typography variant="subtitle1" component="h3" sx={{ mb: 2 }}>
            After this transfer
          </Typography>
          <DescriptionList
            items={[
              { label: 'Left on this account', value: formatShareAmount(left, currencyCode) },
            ]}
          />
        </Box>
      )}
    </DraftForm>
  );
}
