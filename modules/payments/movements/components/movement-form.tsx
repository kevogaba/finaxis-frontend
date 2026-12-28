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
import { REASON_MAX } from '../../transfers/transfer-form';
import { askMovement } from '../movement-actions';
import { movementFormSchema, type MovementFormValues } from '../movement-form';
import { MOVEMENTS_PATH } from '../movement-rules';
import type { EndChoices } from '../movement-service';

/** Asks to move money between a vault, a bank account and a float. */
export function MovementForm({
  choices: { from, to, held, currencyCode, truncated },
  today,
  contextOrganisationId,
}: {
  choices: EndChoices;
  /** The business date, `yyyy-mm-dd`; `undefined` where it isn't known. */
  today: string | undefined;
  contextOrganisationId: string;
}) {
  const schema = useMemo(
    () => movementFormSchema(currencyCode, { held, ...(today !== undefined && { today }) }),
    [currencyCode, held, today],
  );
  const only = from.length === 1 ? from[0]?.value : undefined;
  const form = useForm<MovementFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      from: only ?? '',
      to: '',
      amount: '',
      expectedOn: today ?? '',
      reason: '',
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const labels = {
    from: 'From',
    to: 'To',
    amount: `Amount (${currencyCode})`,
    expectedOn: 'Expected to arrive on',
    reason: 'Reason',
  };
  const state = useDraftForm(form, {
    action: askMovement,
    labels,
    sent: { currencyCode },
    contextOrganisationId,
  });
  const first = truncated ? 'Only the first 100 vaults and accounts are listed.' : null;
  return (
    <DraftForm state={state} submitLabel="Ask for approval" cancelHref={MOVEMENTS_PATH}>
      <DraftPicker
        control={control}
        name="from"
        label={labels.from}
        required
        options={from}
        help={first ?? 'A vault, a bank account or a float.'}
      />
      <DraftPicker
        control={control}
        name="to"
        label={labels.to}
        required
        options={to}
        help={first ?? 'One of the two is always a bank account or a float.'}
      />
      <DraftTextField
        control={control}
        name="amount"
        label={labels.amount}
        required
        maxLength={24}
      />
      <DraftTextField
        control={control}
        name="expectedOn"
        label={labels.expectedOn}
        type="date"
        required
        help="If it is late, it is listed under Statements, Differences."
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
