'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import type { SelectOption } from '@/lib/countries';
import {
  DraftForm,
  DraftPicker,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { withLimits } from '../../accounts/components/settings-fields';
import type { Choices } from '../../accounts/settlement-account-service';
import { startReceiving } from '../receipt-actions';
import { RECEIPTS_PATH } from '../receipt-rules';
import { PAYER_CHOICES, startReceivingSchema, type StartReceivingValues } from '../receive-form';

/** Where the money is, how much and whose. Nothing is recorded here, so leaving it holds nobody
 * back. */
export function StartReceivingForm({
  accounts,
  employers,
  employersHelp,
  currencyCode,
  defaults,
  payerId,
  contextOrganisationId,
}: {
  accounts: Choices;
  /** `null` where the reader can't see employers: an employer is then no choice. */
  employers: readonly SelectOption[] | null;
  employersHelp?: string;
  currencyCode: string;
  /** What the address already says, for somebody who came back to change it. */
  defaults: Pick<StartReceivingValues, 'accountId' | 'amount'>;
  /** The member the page opened for, whom the form then doesn't ask about. */
  payerId?: string;
  contextOrganisationId: string;
}) {
  const schema = useMemo(
    () => startReceivingSchema(currencyCode, payerId !== undefined),
    [currencyCode, payerId],
  );
  const form = useForm<StartReceivingValues>({
    resolver: zodResolver(schema),
    defaultValues: { ...defaults, from: 'member', memberNumber: '', employerId: '' },
  });
  const { control } = form;
  const from = useWatch({ control, name: 'from' });
  const amountLabel = `Amount (${currencyCode})`;
  const state = useDraftForm(form, {
    action: startReceiving,
    labels: {
      ...{ accountId: 'Received in', amount: amountLabel },
      ...(payerId === undefined && { from: 'Who is it from' }),
      ...(payerId === undefined && from === 'member' && { memberNumber: 'Member number' }),
      ...(from === 'employer' && { employerId: 'Employer' }),
    },
    sent: { currencyCode, ...(payerId !== undefined && { payerId }) },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Continue" cancelHref={RECEIPTS_PATH}>
      <DraftPicker
        control={control}
        name="accountId"
        label="Received in"
        required
        options={accounts.options}
        help={withLimits('Where the money is now.', accounts, 'accounts')}
      />
      <DraftTextField control={control} name="amount" label={amountLabel} required maxLength={24} />
      {payerId === undefined && (
        <DraftSelect
          control={control}
          name="from"
          label="Who is it from"
          required
          options={(['member', 'employer', 'unknown'] as const)
            .filter((value) => value !== 'employer' || employers !== null)
            .map((value) => ({ value, label: PAYER_CHOICES[value] }))}
        />
      )}
      {payerId === undefined && from === 'member' && (
        <DraftTextField
          control={control}
          name="memberNumber"
          label="Member number"
          required
          maxLength={100}
          help="The whole number. You see what the money pays before you record it."
        />
      )}
      {from === 'employer' && (
        <DraftPicker
          control={control}
          name="employerId"
          label="Employer"
          required
          options={employers ?? []}
          help={employersHelp}
        />
      )}
      {from === 'unknown' && (
        <Alert severity="info" role="note">
          The money waits as unidentified until somebody finds out whose it is.
        </Alert>
      )}
    </DraftForm>
  );
}
