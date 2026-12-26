'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { onRecord } from '../../applications/components/draft-form-parts';
import { employmentLabels, EmploymentFields } from '../../applications/components/employment-form';
import {
  employmentFormSchema,
  type EmploymentFormValues,
} from '../../applications/employment-schema';
import type { EmployerChoices } from '../../employers/employer-service';
import { withKept } from '../kept';
import { proposeEmployment } from '../set-change-actions';
import { removalSchema } from '../set-change-schemas';
import { SetChangeFrame, type SetChangeForm } from './set-change-frame';

interface EmploymentChangeFormProps extends SetChangeForm {
  defaults: EmploymentFormValues;
  /** The employers to choose from when one is added. */
  choices?: EmployerChoices;
  mask?: string | null;
  removes?: boolean;
}

/** One employment of an admitted member: added, changed or taken off. */
export function EmploymentChangeForm({
  defaults,
  choices,
  mask,
  removes = false,
  ...set
}: EmploymentChangeFormProps) {
  const form = useForm<EmploymentFormValues>({
    resolver: zodResolver(
      withKept(
        removes ? (removalSchema as unknown as typeof employmentFormSchema) : employmentFormSchema,
        set.kept,
      ),
    ),
    defaultValues: { ...defaults, payrollNumber: '', others: [], kept: set.kept.map(() => '') },
  });
  const { control } = form;
  useUnsavedForm(control);
  return (
    <SetChangeFrame
      {...set}
      label={choices ? 'Add employment' : removes ? 'Remove employment' : 'Edit employment'}
      form={form}
      action={proposeEmployment}
      removes={removes ? 'This employment' : undefined}
      tab={`/members/${set.draft.memberId}/employment`}
      steps={
        removes
          ? []
          : [
              {
                label: 'Employment',
                helper: 'What the record will have',
                labels: employmentLabels(choices !== undefined),
                content: (
                  <EmploymentFields
                    control={control}
                    choices={choices}
                    payrollHelp={onRecord(mask, true)}
                  />
                ),
              },
            ]
      }
    />
  );
}
