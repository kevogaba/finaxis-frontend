'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import type { DepositFamily } from '../../families';
import { placeLegalHold } from '../deposit-request-actions';
import { holdsPath } from '../deposit-request-rules';
import {
  legalHoldSchema,
  ORDER_REFERENCE_MAX,
  REQUEST_REASON_MAX,
  type LegalHoldValues,
} from '../deposit-request-schemas';

/** Asks to keep the amount of a court order in the account. A second person approves it. */
export function LegalHoldForm({
  family,
  accountId,
  currencyCode,
  contextOrganisationId,
}: {
  family: DepositFamily;
  accountId: string;
  currencyCode: string;
  contextOrganisationId: string;
}) {
  const schema = useMemo(() => legalHoldSchema(currencyCode), [currencyCode]);
  const form = useForm<LegalHoldValues>({
    resolver: zodResolver(schema),
    defaultValues: { amount: '', reference: '', reason: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const labels = {
    amount: `Amount in the order (${currencyCode})`,
    reference: 'Number of the court order',
    reason: 'Why',
  };
  const state = useDraftForm(form, {
    action: placeLegalHold,
    labels,
    sent: { family, accountId, currencyCode },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Ask for approval"
      cancelHref={holdsPath(family, accountId)}
    >
      <DraftTextField
        control={control}
        name="amount"
        label={labels.amount}
        required
        maxLength={24}
      />
      <DraftTextField
        control={control}
        name="reference"
        label={labels.reference}
        required
        maxLength={ORDER_REFERENCE_MAX}
        help="Never write a person’s name here."
      />
      <DraftTextField
        control={control}
        name="reason"
        label={labels.reason}
        required
        multiline
        maxLength={REQUEST_REASON_MAX}
        help="Whoever approves reads this. It is kept with the account."
      />
    </DraftForm>
  );
}
