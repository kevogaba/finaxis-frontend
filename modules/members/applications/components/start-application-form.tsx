'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { SelectOption } from '@/lib/countries';
import { startApplication } from '../application-actions';
import { APPLICATIONS_PATH } from '../application-rules';
import { startFormSchema, type StartFormValues } from '../application-schemas';
import { DraftForm, DraftPicker, DraftSelect, DraftTextField } from './draft-form-parts';
import { useDraftForm } from './use-draft-form';

const LABELS = {
  firstName: 'First name',
  middleName: 'Middle name',
  lastName: 'Last name',
  homeBranchId: 'Home branch',
  preferredLanguage: 'Preferred language',
} as const satisfies Record<keyof StartFormValues, string>;

interface StartApplicationFormProps {
  branches: readonly SelectOption[];
  branchesNote?: string;
  languages: readonly SelectOption[];
  /** The institution's own language, or `''` where this person can't see it. */
  defaultLanguage: string;
  contextOrganisationId?: string;
}

/** The least an application needs: who it is for, and which branch they join. Everything else is
 * added on its record, which a success opens. */
export function StartApplicationForm({
  branches,
  branchesNote,
  languages,
  defaultLanguage,
  contextOrganisationId,
}: StartApplicationFormProps) {
  const form = useForm<StartFormValues>({
    resolver: zodResolver(startFormSchema),
    defaultValues: {
      firstName: '',
      middleName: '',
      lastName: '',
      homeBranchId: branches.length === 1 ? (branches[0]?.value ?? '') : '',
      preferredLanguage: defaultLanguage,
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: startApplication,
    labels: LABELS,
    contextOrganisationId,
  });

  return (
    <DraftForm state={state} submitLabel="Start application" cancelHref={APPLICATIONS_PATH}>
      <DraftTextField
        control={control}
        name="firstName"
        label={LABELS.firstName}
        required
        maxLength={100}
      />
      <DraftTextField
        control={control}
        name="middleName"
        label={LABELS.middleName}
        maxLength={100}
      />
      <DraftTextField
        control={control}
        name="lastName"
        label={LABELS.lastName}
        required
        maxLength={100}
      />
      <DraftPicker
        control={control}
        name="homeBranchId"
        label={LABELS.homeBranchId}
        required
        options={branches}
        help={branchesNote}
      />
      <DraftSelect
        control={control}
        name="preferredLanguage"
        label={LABELS.preferredLanguage}
        options={languages}
        emptyLabel="Not chosen"
        help="The language the society writes to them in. English when none is chosen."
      />
    </DraftForm>
  );
}
