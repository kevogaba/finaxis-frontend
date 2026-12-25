'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { EmployerChoices } from '../../employers/employer-service';
import type { FormAction } from '@/lib/api/action-result';
import { saveEmployment } from '../application-actions';
import { employmentFormSchema, type EmploymentFormValues } from '../employment-schema';
import { DraftForm, DraftPicker, DraftTextField } from './draft-form-parts';
import { useDraftForm, type DraftRef } from './use-draft-form';

interface EmploymentFormProps {
  draft: DraftRef;
  defaults: EmploymentFormValues;
  /** The employers to choose from when one is added. Without them this edits a recorded employment,
   * whose employer never changes. */
  choices?: EmployerChoices;
  contextOrganisationId?: string;
}

export function EmploymentForm({
  draft,
  defaults,
  choices,
  contextOrganisationId,
}: EmploymentFormProps) {
  const form = useForm<EmploymentFormValues>({
    resolver: zodResolver(employmentFormSchema),
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const action: FormAction = async (previous, formData) => {
    const result = await saveEmployment(previous, formData);
    if (result.ok || result.code !== 'member.employment_employer_unavailable') return result;
    return choices
      ? {
          ...result,
          formError: "This employer isn't active any more. Nothing was saved.",
          fieldErrors: { employerId: 'Choose another employer.' },
        }
      : {
          ...result,
          formError:
            "This employer isn't active any more, so the first day can't change and the last day can only move earlier. Nothing was saved.",
        };
  };
  const labels = {
    ...(choices && { employerId: 'Employer' }),
    payrollNumber: 'Payroll number',
    fromDate: 'First day',
    toDate: 'Last day',
  };
  const state = useDraftForm(form, { action, labels, draft, contextOrganisationId });
  const tab = `/members/${draft.memberId}/employment`;
  return (
    <DraftForm
      state={state}
      submitLabel={choices ? 'Add employment' : 'Save changes'}
      cancelHref={tab}
      // A change gives an employment a new id, so the way back is the tab.
      reloadHref={tab}
      reloadLabel="See what is recorded"
    >
      {choices && (
        <DraftPicker
          control={control}
          name="employerId"
          label="Employer"
          required
          options={choices.options}
          help={
            choices.capped
              ? `Only the first ${String(choices.options.length)} active employers are listed.`
              : undefined
          }
        />
      )}
      <DraftTextField
        control={control}
        name="payrollNumber"
        label="Payroll number"
        maxLength={60}
        help="Optional. The employer's own number for this person."
      />
      <DraftTextField control={control} name="fromDate" label="First day" type="date" required />
      <DraftTextField
        control={control}
        name="toDate"
        label="Last day"
        type="date"
        help="Leave it empty while they still work there."
      />
    </DraftForm>
  );
}
