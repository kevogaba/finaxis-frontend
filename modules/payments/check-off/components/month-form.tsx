'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { SelectOption } from '@/lib/countries';
import {
  DraftForm,
  DraftPicker,
  DraftSelect,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import type { EmployerChoices } from '@/modules/members/employers/employer-service';
import { withLimits } from '../../accounts/components/settings-fields';
import type { Choices } from '../../accounts/settlement-account-service';
import { startMonth } from '../cycle-actions';
import { monthFormSchema, type MonthFormValues } from '../cycle-form';
import { CHECK_OFF_PATH } from '../cycle-rules';

const LABELS = { employerId: 'Employer', month: 'Month', layoutId: 'Layout of the list' } as const;

/** Starts a month with an employer, and has its list made. */
export function MonthForm({
  employers,
  months,
  layouts,
  contextOrganisationId,
}: {
  employers: EmployerChoices;
  /** This month and the next, in that order. */
  months: readonly SelectOption[];
  layouts: Choices;
  contextOrganisationId: string;
}) {
  const only = layouts.options.length === 1 ? layouts.options[0]?.value : undefined;
  const form = useForm<MonthFormValues>({
    resolver: zodResolver(monthFormSchema),
    defaultValues: { employerId: '', month: months[0]?.value ?? '', layoutId: only ?? '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, { action: startMonth, labels: LABELS, contextOrganisationId });
  return (
    <DraftForm state={state} submitLabel="Start and make the list" cancelHref={CHECK_OFF_PATH}>
      <DraftPicker
        control={control}
        name="employerId"
        label={LABELS.employerId}
        required
        options={employers.options}
        help={
          employers.capped
            ? 'Only the first 500 employers are listed.'
            : 'Employers are kept under Members.'
        }
      />
      <DraftSelect
        control={control}
        name="month"
        label={LABELS.month}
        required
        options={months}
        help="The month whose pay the employer deducts from."
      />
      <DraftPicker
        control={control}
        name="layoutId"
        label={LABELS.layoutId}
        required
        options={layouts.options}
        help={withLimits('The columns the employer expects.', layouts, 'layouts')}
      />
    </DraftForm>
  );
}
