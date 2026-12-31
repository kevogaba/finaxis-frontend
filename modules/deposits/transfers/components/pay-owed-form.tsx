'use client';

import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { accountPath } from '../../accounts/deposit-account-rules';
import { LastQuestion } from '../../components/last-question';
import { formatMoney } from '../../products/deposit-product-rules';
import { payOwed } from '../transfer-actions';
import { BY_ORDER, OWED_LABELS, payOwedPath, type Owed } from '../transfer-rules';
import { payOwedSchema, type PayOwedValues } from '../transfer-schemas';

/** Pays what a member owes with their savings. */
export function PayOwedForm({
  accountId,
  accountLabel,
  currencyCode,
  most,
  kinds,
  contextOrganisationId,
}: {
  accountId: string;
  accountLabel: string;
  currencyCode: string;
  most: string;
  /** What the member owes, or everything that can be owed where that isn't known. */
  kinds: readonly Owed[];
  contextOrganisationId: string;
}) {
  const schema = useMemo(() => payOwedSchema(most, currencyCode), [most, currencyCode]);
  const form = useForm<PayOwedValues>({
    resolver: zodResolver(schema),
    defaultValues: { obligation: BY_ORDER, amount: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const [asking, setAsking] = useState(false);
  const [obligation, amount] = useWatch({ control, name: ['obligation', 'amount'] });
  const labels = { obligation: 'What to pay', amount: `Amount (${currencyCode})` };
  const state = useDraftForm(form, {
    action: payOwed,
    labels,
    sent: { accountId },
    contextOrganisationId,
  });
  const ask = () => {
    void form.handleSubmit(() => {
      setAsking(true);
    }, state.save)();
  };
  return (
    <>
      <DraftForm
        state={{ ...state, save: ask }}
        submitLabel="Pay it"
        cancelHref={accountPath('savings', accountId)}
        reloadHref={payOwedPath(accountId)}
      >
        <DraftSelect
          control={control}
          name="obligation"
          label={labels.obligation}
          required
          options={[
            { value: BY_ORDER, label: 'What comes first in the by-laws' },
            ...kinds.map((value) => ({ value, label: OWED_LABELS[value] })),
          ]}
        />
        <DraftTextField
          control={control}
          name="amount"
          label={labels.amount}
          required
          maxLength={24}
          help={`The account can pay ${formatMoney(most, currencyCode)}. More than the member owes is refused.`}
        />
      </DraftForm>
      <LastQuestion
        open={asking}
        title={`Pay ${asking ? formatMoney(amount.trim(), currencyCode) : 'it'}?`}
        confirmLabel="Pay it"
        onClose={() => {
          setAsking(false);
        }}
        onConfirm={() => {
          setAsking(false);
          state.save();
        }}
      >
        From {accountLabel} to{' '}
        {obligation === BY_ORDER
          ? 'what the member owes, in the order of the by-laws'
          : `the member’s ${OWED_LABELS[obligation].toLowerCase()}`}
        . It happens at once and can’t be undone here.
      </LastQuestion>
    </>
  );
}
