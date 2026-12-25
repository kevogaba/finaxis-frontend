'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { SelectOption } from '@/lib/countries';
import { startApplication } from '../application-actions';
import { APPLICATIONS_PATH, entityNameHelp } from '../application-rules';
import { startFormSchema, type StartFormValues } from '../application-schemas';
import { DraftForm, DraftPicker, DraftSelect, DraftTextField } from './draft-form-parts';
import { useDraftForm } from './use-draft-form';

const LABELS = {
  memberType: 'Member type',
  firstName: 'First name',
  middleName: 'Middle name',
  lastName: 'Last name',
  name: 'Name',
  homeBranchId: 'Home branch',
  preferredLanguage: 'Preferred language',
} as const satisfies Record<keyof StartFormValues, string>;

interface StartApplicationFormProps {
  /** The types the by-laws admit, at least one. */
  memberTypes: readonly SelectOption[];
  branches: readonly SelectOption[];
  branchesNote?: string;
  languages: readonly SelectOption[];
  /** The institution's own language, or `''` where this person can't see it. */
  defaultLanguage: string;
  contextOrganisationId?: string;
}

/** A person where the by-laws admit one, or else the first type they do. */
const startingType = (types: readonly SelectOption[]) =>
  startFormSchema.shape.memberType
    .catch('INDIVIDUAL')
    .parse(types.some(({ value }) => value === 'INDIVIDUAL') ? 'INDIVIDUAL' : types[0]?.value);

/** The least an application needs: who it is for, and which branch they join. Everything else is
 * added on its record, which a success opens. */
export function StartApplicationForm({
  memberTypes,
  branches,
  branchesNote,
  languages,
  defaultLanguage,
  contextOrganisationId,
}: StartApplicationFormProps) {
  const form = useForm<StartFormValues>({
    resolver: zodResolver(startFormSchema),
    defaultValues: {
      memberType: startingType(memberTypes),
      firstName: '',
      middleName: '',
      lastName: '',
      name: '',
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

  const memberType = useWatch({ control, name: 'memberType' });

  return (
    <DraftForm state={state} submitLabel="Start application" cancelHref={APPLICATIONS_PATH}>
      {/* One type is no choice. */}
      {memberTypes.length > 1 && (
        <DraftSelect
          control={control}
          name="memberType"
          label={LABELS.memberType}
          required
          options={memberTypes}
          help="It can't be changed once the application is started."
        />
      )}
      {memberType === 'INDIVIDUAL' ? (
        <>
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
        </>
      ) : (
        <DraftTextField
          control={control}
          name="name"
          label={LABELS.name}
          required
          maxLength={200}
          help={entityNameHelp(memberType)}
        />
      )}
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
