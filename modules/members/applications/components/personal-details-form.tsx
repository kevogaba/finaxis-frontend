'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type Control, type Path } from 'react-hook-form';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { withCurrent, type SelectOption } from '@/lib/countries';
import type { FormAction } from '@/lib/api/action-result';
import { saveEntityName, saveNameAndMembership, savePersonalDetails } from '../application-actions';
import { entityNameHelp } from '../application-rules';
import {
  entityFormSchema,
  personalFormSchema,
  type EntityFormValues,
  type PersonalFormValues,
} from '../application-schemas';
import { DraftForm, DraftPicker, DraftSelect, DraftTextField } from './draft-form-parts';
import { useDraftForm, type DraftRef } from './use-draft-form';

const NAME_LABELS = {
  firstName: 'First name',
  middleName: 'Middle name',
  lastName: 'Last name',
  homeBranchId: 'Home branch',
  preferredLanguage: 'Preferred language',
} as const satisfies Partial<Record<keyof PersonalFormValues, string>>;

const PERSONAL_LABELS = {
  dateOfBirth: 'Date of birth',
  placeOfBirth: 'Place of birth',
  gender: 'Gender',
  maritalStatus: 'Marital status',
  nationality: 'Nationality',
  occupation: 'Occupation',
} as const satisfies Record<Exclude<keyof PersonalFormValues, keyof typeof NAME_LABELS>, string>;

const GENDERS = ['FEMALE', 'MALE', 'OTHER', 'UNDISCLOSED'];
const MARITAL_STATUSES = ['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED', 'SEPARATED', 'UNDISCLOSED'];

/** The values in words, with the stored one among them even when this list doesn't know it. */
const inWords = (values: readonly string[], stored: string): SelectOption[] =>
  withCurrent(
    values.map((value) => ({ value, label: value })),
    stored,
  ).map(({ value }) => ({ value, label: humanizeEnum(value) }));

interface PersonFormProps {
  draft: DraftRef;
  /** Everything stored about the person: each page shows its part and sends all of it. */
  defaults: PersonalFormValues;
  contextOrganisationId?: string;
}

/** One of the two pages over the person: `labels` are the fields it shows. */
function usePersonForm(
  { draft, defaults, contextOrganisationId }: PersonFormProps,
  action: FormAction,
  labels: Partial<Record<keyof PersonalFormValues, string>>,
) {
  const form = useForm<PersonalFormValues>({
    resolver: zodResolver(personalFormSchema),
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, { action, labels, draft, contextOrganisationId });
  return {
    control,
    frame: {
      state,
      submitLabel: 'Save changes',
      cancelHref: `/members/${draft.memberId}`,
    },
  };
}

interface MembershipChoices {
  branches: readonly SelectOption[];
  branchesNote?: string;
  languages: readonly SelectOption[];
}

/** The branch and the language, which a member of any type has. */
function MembershipFields<V extends EntityFormValues | PersonalFormValues>({
  control,
  branches,
  branchesNote,
  languages,
}: MembershipChoices & { control: Control<V> }) {
  return (
    <>
      <DraftPicker
        control={control}
        name={'homeBranchId' as Path<V>}
        label={NAME_LABELS.homeBranchId}
        required
        options={branches}
        help={branchesNote}
      />
      <DraftSelect
        control={control}
        name={'preferredLanguage' as Path<V>}
        label={NAME_LABELS.preferredLanguage}
        required
        options={languages}
        help="The language the society writes to them in."
      />
    </>
  );
}

const ENTITY_LABELS = {
  name: 'Name',
  homeBranchId: NAME_LABELS.homeBranchId,
  preferredLanguage: NAME_LABELS.preferredLanguage,
} as const satisfies Record<keyof EntityFormValues, string>;

/** The name and membership of a joint, group or corporate member, who has one name. */
export function EntityNameForm({
  draft,
  defaults,
  memberType,
  contextOrganisationId,
  ...choices
}: MembershipChoices & {
  draft: DraftRef;
  defaults: EntityFormValues;
  memberType: string;
  contextOrganisationId?: string;
}) {
  const form = useForm<EntityFormValues>({
    resolver: zodResolver(entityFormSchema),
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: saveEntityName,
    labels: ENTITY_LABELS,
    draft,
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Save changes"
      cancelHref={`/members/${draft.memberId}`}
      reloadHref={`/members/${draft.memberId}/edit/name`}
    >
      <DraftTextField
        control={control}
        name="name"
        label={ENTITY_LABELS.name}
        required
        maxLength={200}
        help={entityNameHelp(memberType)}
      />
      <MembershipFields control={control} {...choices} />
    </DraftForm>
  );
}

export function NameAndMembershipForm({
  branches,
  branchesNote,
  languages,
  ...person
}: PersonFormProps & MembershipChoices) {
  const { control, frame } = usePersonForm(person, saveNameAndMembership, NAME_LABELS);
  return (
    <DraftForm {...frame} reloadHref={`/members/${person.draft.memberId}/edit/name`}>
      <DraftTextField
        control={control}
        name="firstName"
        label={NAME_LABELS.firstName}
        required
        maxLength={100}
      />
      <DraftTextField
        control={control}
        name="middleName"
        label={NAME_LABELS.middleName}
        maxLength={100}
      />
      <DraftTextField
        control={control}
        name="lastName"
        label={NAME_LABELS.lastName}
        required
        maxLength={100}
      />
      <MembershipFields {...{ control, branches, branchesNote, languages }} />
    </DraftForm>
  );
}

export function PersonalDetailsForm({
  countries,
  ...person
}: PersonFormProps & { countries: readonly SelectOption[] }) {
  const { control, frame } = usePersonForm(person, savePersonalDetails, PERSONAL_LABELS);
  return (
    <DraftForm {...frame} reloadHref={`/members/${person.draft.memberId}/edit/personal`}>
      <DraftTextField
        control={control}
        name="dateOfBirth"
        label={PERSONAL_LABELS.dateOfBirth}
        type="date"
        help={
          person.draft.proposes
            ? undefined
            : 'Personal details count as added once this is recorded.'
        }
      />
      <DraftTextField
        control={control}
        name="placeOfBirth"
        label={PERSONAL_LABELS.placeOfBirth}
        maxLength={100}
      />
      <DraftSelect
        control={control}
        name="gender"
        label={PERSONAL_LABELS.gender}
        options={inWords(GENDERS, person.defaults.gender)}
      />
      <DraftSelect
        control={control}
        name="maritalStatus"
        label={PERSONAL_LABELS.maritalStatus}
        options={inWords(MARITAL_STATUSES, person.defaults.maritalStatus)}
      />
      <DraftPicker
        control={control}
        name="nationality"
        label={PERSONAL_LABELS.nationality}
        options={countries}
      />
      <DraftTextField
        control={control}
        name="occupation"
        label={PERSONAL_LABELS.occupation}
        maxLength={100}
      />
    </DraftForm>
  );
}
