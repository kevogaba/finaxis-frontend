'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { amendSavingsAccount } from '../deposit-opening-actions';
import type { TermKind } from '../deposit-opening-rules';
import { savingsDetailsSchema, type SavingsDetailsValues } from '../deposit-opening-schemas';
import { savingsLabels, SavingsOpeningFields } from './savings-opening-fields';

interface SavingsOpeningFormProps {
  /** What names the line, and the page of the list it was opened from. */
  line: Readonly<
    Record<'batchId' | 'memberId' | 'productId' | 'oldAccountNumber' | 'page' | 'size', string>
  >;
  values: SavingsDetailsValues;
  term: TermKind;
  currencyCode: string;
  openingDate: string;
  cancelHref: string;
  contextOrganisationId: string;
}

/** What a savings account of the old books held, when it is there already. */
export function SavingsOpeningForm({
  line,
  values,
  term,
  currencyCode,
  openingDate,
  cancelHref,
  contextOrganisationId,
}: SavingsOpeningFormProps) {
  const form = useForm<SavingsDetailsValues>({
    resolver: zodResolver(savingsDetailsSchema({ currencyCode, openingDate, term })) as never,
    defaultValues: values,
  });
  const { control } = form;
  useUnsavedForm(control);
  const amount = `Balance (${currencyCode})`;
  const state = useDraftForm(form, {
    action: amendSavingsAccount,
    labels: { amount, ...savingsLabels(term) },
    sent: line,
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Save" cancelHref={cancelHref}>
      <DraftTextField control={control} name="amount" label={amount} required maxLength={24} />
      <SavingsOpeningFields control={control} term={term} />
    </DraftForm>
  );
}
