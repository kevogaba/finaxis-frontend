'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftPicker,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import type { Choices } from '../../accounts/settlement-account-service';
import { MY_TILL_PATH } from '../../my-till/my-till-rules';
import { askTransfer } from '../transfer-actions';
import { REASON_MAX, sendCashSchema, type SendCashValues } from '../transfer-form';

/** Asks to send cash out of the caller's own till. Nothing moves until it is received. */
export function SendCashForm({
  fromTillId,
  currencyCode,
  held,
  amount,
  destinations,
  contextOrganisationId,
}: {
  fromTillId: string;
  currencyCode: string;
  /** What the till holds now. */
  held: string;
  /** What to start from: all of it for a till that was counted, otherwise ''. */
  amount: string;
  destinations: Choices & { vaultId: string | null };
  contextOrganisationId: string;
}) {
  const schema = useMemo(() => sendCashSchema(currencyCode, held), [currencyCode, held]);
  const form = useForm<SendCashValues>({
    resolver: zodResolver(schema),
    defaultValues: { toTillId: destinations.vaultId ?? '', amount, reason: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const labels = {
    toTillId: 'Send it to',
    amount: `Amount (${currencyCode})`,
    reason: 'Reason',
  };
  const state = useDraftForm(form, {
    action: askTransfer,
    labels,
    sent: { fromTillId, currencyCode },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Ask to send" cancelHref={MY_TILL_PATH}>
      <DraftPicker
        control={control}
        name="toTillId"
        label={labels.toTillId}
        required
        options={destinations.options}
        help={
          destinations.truncated
            ? 'Only the first 100 tills are listed.'
            : 'The vault of your branch, or another till.'
        }
      />
      <DraftTextField
        control={control}
        name="amount"
        label={labels.amount}
        required
        maxLength={24}
        help={amount === '' ? undefined : 'Everything in the till, because you are closing it.'}
      />
      <DraftTextField
        control={control}
        name="reason"
        label={labels.reason}
        maxLength={REASON_MAX}
      />
    </DraftForm>
  );
}
