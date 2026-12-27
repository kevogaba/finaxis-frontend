'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch, type Control } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { EmployerChoices } from '../../employers/employer-service';
import type { FormAction } from '@/lib/api/action-result';
import { saveEmployment } from '../application-actions';
import { employmentFormSchema, type EmploymentFormValues } from '../employment-schema';
import { explainEmployer } from '../sets-explained';
import {
  DraftCheckbox,
  DraftForm,
  DraftPicker,
  DraftTextField,
  staysOnRecord,
} from './draft-form-parts';
import { useDraftForm, type DraftRef } from './use-draft-form';

export const employmentLabels = (choosing: boolean) => ({
  ...(choosing && { employerId: 'Employer' }),
  payrollNumber: 'Payroll number',
  fromDate: 'First day',
  toDate: 'Last day',
});

interface EmploymentFieldsProps {
  control: Control<EmploymentFormValues>;
  choices?: EmployerChoices;
  /** The payroll number on record, where only part of it is shown. */
  payrollMask?: string;
}

export function EmploymentFields({ control, choices, payrollMask }: EmploymentFieldsProps) {
  const removesNumber = useWatch({ control, name: 'removesPayrollNumber' }) === true;
  return (
    <>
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
        disabled={removesNumber}
        help={
          removesNumber
            ? 'The number on record is taken off.'
            : (staysOnRecord(payrollMask) ?? "Optional. The employer's own number for this person.")
        }
      />
      {payrollMask !== undefined && (
        <DraftCheckbox
          control={control}
          name="removesPayrollNumber"
          label="Take the payroll number off"
        />
      )}
      <DraftTextField control={control} name="fromDate" label="First day" type="date" required />
      <DraftTextField
        control={control}
        name="toDate"
        label="Last day"
        type="date"
        help="Leave it empty while they still work there."
      />
    </>
  );
}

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
  const action: FormAction = async (previous, formData) =>
    explainEmployer(await saveEmployment(previous, formData), choices !== undefined);
  const labels = employmentLabels(choices !== undefined);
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
      <EmploymentFields control={control} choices={choices} />
    </DraftForm>
  );
}
