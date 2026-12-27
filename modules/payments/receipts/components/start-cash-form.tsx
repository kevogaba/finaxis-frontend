'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { MY_TILL_PATH } from '../../my-till/my-till-rules';
import { startCash } from '../receipt-actions';
import { startCashSchema, type StartCashValues } from '../take-cash-form';

/** Who pays and how much. Nothing is recorded here, so leaving it holds nobody back. */
export function StartCashForm({
  memberId,
  currencyCode,
  amount,
  contextOrganisationId,
}: {
  /** `null` while nobody was found yet: the form then asks for the member's number. */
  memberId: string | null;
  currencyCode: string;
  amount: string;
  contextOrganisationId: string;
}) {
  const schema = useMemo(
    () => startCashSchema(currencyCode, memberId === null),
    [currencyCode, memberId],
  );
  const form = useForm<StartCashValues>({
    resolver: zodResolver(schema),
    defaultValues: { memberNumber: '', amount },
  });
  const { control } = form;
  const amountLabel = `Amount received (${currencyCode})`;
  const state = useDraftForm(form, {
    action: startCash,
    labels: {
      ...(memberId === null && { memberNumber: 'Member number' }),
      amount: amountLabel,
    },
    sent: { memberId: memberId ?? '', currencyCode },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Continue" cancelHref={MY_TILL_PATH}>
      {memberId === null && (
        <DraftTextField
          control={control}
          name="memberNumber"
          label="Member number"
          required
          maxLength={100}
          help="The whole number. To look for a member by name, open Members and use Find a member."
        />
      )}
      <DraftTextField
        control={control}
        name="amount"
        label={amountLabel}
        required
        maxLength={24}
        help="Count the cash first. You see what it pays before you take it."
      />
    </DraftForm>
  );
}
