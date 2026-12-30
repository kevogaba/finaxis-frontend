'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { formatMoney } from '../../products/deposit-product-rules';
import { agreeMonthlyAmount } from '../deposit-account-actions';
import { monthlyPath, startMonths } from '../deposit-account-rules';
import { monthlyAmountSchema, type MonthlyAmountValues } from '../deposit-account-schemas';

interface MonthlyAmountFormProps {
  accountId: string;
  currencyCode: string;
  today: string;
  least: { amount: string; currency: string } | null;
  contextOrganisationId: string;
}

/** What the member agreed to pay each month, from a month on. */
export function MonthlyAmountForm({
  accountId,
  currencyCode,
  today,
  least,
  contextOrganisationId,
}: MonthlyAmountFormProps) {
  const schema = useMemo(
    () => monthlyAmountSchema({ currencyCode, today, least: least?.amount }),
    [currencyCode, today, least?.amount],
  );
  const months = startMonths(today);
  const form = useForm<MonthlyAmountValues>({
    resolver: zodResolver(schema),
    defaultValues: { amount: '', from: months[0]?.value ?? '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const labels = { amount: `New monthly amount (${currencyCode})`, from: 'From' };
  const state = useDraftForm(form, {
    action: agreeMonthlyAmount,
    labels,
    sent: { accountId, currencyCode },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Save" cancelHref={monthlyPath(accountId)}>
      <DraftTextField
        control={control}
        name="amount"
        label={labels.amount}
        required
        maxLength={24}
        help={
          least
            ? `At least ${formatMoney(least.amount, least.currency)}, from the by-laws.`
            : undefined
        }
      />
      <DraftSelect control={control} name="from" label={labels.from} required options={months} />
    </DraftForm>
  );
}
