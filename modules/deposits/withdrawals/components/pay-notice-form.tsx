'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { DraftForm } from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { PREFERRED } from '@/modules/payments/payouts/pay-back-form';
import { SIGNERS_LABEL } from '../../components/signers-field';
import { payNotice } from '../withdrawal-actions';
import { payNoticePath, withdrawalPath } from '../withdrawal-rules';
import { payNoticeSchema, type PayNoticeValues } from '../withdrawal-schemas';
import type { Signer } from '../withdrawal-service';
import { CHANNEL_LABEL, PaymentFields } from './payment-fields';

/** Pays an announced withdrawal: its amount was fixed when the member announced it. */
export function PayNoticeForm({
  withdrawalId,
  signers,
  required,
  contextOrganisationId,
}: {
  withdrawalId: string;
  signers: readonly Signer[];
  required: number | null;
  contextOrganisationId: string;
}) {
  const form = useForm<PayNoticeValues>({
    resolver: zodResolver(payNoticeSchema(required)),
    defaultValues: { channel: PREFERRED, signedBy: [] },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: payNotice,
    labels: { channel: CHANNEL_LABEL, ...(required !== null && { signedBy: SIGNERS_LABEL }) },
    sent: { withdrawalId },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Take money out"
      cancelHref={withdrawalPath(withdrawalId)}
      reloadHref={payNoticePath(withdrawalId)}
    >
      <PaymentFields
        control={control}
        names={{ channel: 'channel', signedBy: 'signedBy' }}
        signers={signers}
        required={required}
      />
      <Alert severity="info" role="note">
        The money leaves the account now. If the payment fails, it comes back.
      </Alert>
    </DraftForm>
  );
}
