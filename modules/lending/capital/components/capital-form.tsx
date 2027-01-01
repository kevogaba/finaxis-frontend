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
import { proposeCapital } from '../capital-actions';
import { CAPITAL_PATH } from '../capital-rules';
import { capitalFormSchema, SOURCE_MAX, type CapitalFormValues } from '../capital-schemas';

interface CapitalFormProps {
  currencyCode: string;
  contextOrganisationId: string;
}

export function CapitalForm({ currencyCode, contextOrganisationId }: CapitalFormProps) {
  const labels = {
    asOf: 'As at',
    amount: `Core capital (${currencyCode})`,
    source: 'Where it comes from',
  };
  const schema = useMemo(() => capitalFormSchema(currencyCode), [currencyCode]);
  const form = useForm<CapitalFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { asOf: '', amount: '', source: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: proposeCapital,
    labels,
    sent: { currencyCode },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Send for approval" cancelHref={CAPITAL_PATH}>
      <DraftTextField
        control={control}
        name="asOf"
        label={labels.asOf}
        type="date"
        required
        help="The day the figure is for, such as the end of the last quarter."
      />
      <DraftTextField
        control={control}
        name="amount"
        label={labels.amount}
        required
        help="As the law counts it, such as 84000000."
      />
      <DraftTextField
        control={control}
        name="source"
        label={labels.source}
        required
        multiline
        maxLength={SOURCE_MAX}
        help="Such as Audited accounts 2026, or the return sent to the regulator."
      />
    </DraftForm>
  );
}
