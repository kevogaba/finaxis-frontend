'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { memberPaymentsPath } from '../../held/held-rules';
import { payBackSchema, PREFERRED, type PayBackValues } from '../pay-back-form';
import { payHeldMoneyBack } from '../payout-actions';
import { PAYOUT_CHANNELS } from '../payout-contract';
import { payBackPath, PAYOUT_CHANNEL_LABELS } from '../payout-rules';

/** Pays a member back what a branch holds for them, all of it unless less is typed. */
export function PayBackForm({
  memberId,
  branchId,
  held,
  currencyCode,
  contextOrganisationId,
}: {
  memberId: string;
  branchId: string;
  held: string;
  currencyCode: string;
  contextOrganisationId: string;
}) {
  const form = useForm<PayBackValues>({
    resolver: zodResolver(payBackSchema(currencyCode, held)),
    defaultValues: { amount: held, channel: PREFERRED },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: payHeldMoneyBack,
    labels: { amount: 'Amount', channel: 'Paid by' },
    sent: { memberId, branchId, held, currencyCode },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Ask for the payout"
      cancelHref={memberPaymentsPath(memberId)}
      reloadHref={payBackPath(memberId, branchId)}
    >
      <DraftTextField
        control={control}
        name="amount"
        label={`Amount (${currencyCode})`}
        required
        maxLength={24}
      />
      <DraftSelect
        control={control}
        name="channel"
        label="Paid by"
        required
        options={[
          { value: PREFERRED, label: 'The way the member prefers' },
          ...PAYOUT_CHANNELS.map((value) => ({ value, label: PAYOUT_CHANNEL_LABELS[value] })),
        ]}
        help="Without an approved account, a member who prefers nothing is paid in cash."
      />
    </DraftForm>
  );
}
