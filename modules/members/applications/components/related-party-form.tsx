'use client';

import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch, type Control } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult, FormAction } from '@/lib/api/action-result';
import { withCurrent } from '@/lib/countries';
import { identifierTypeLabel } from '../../record/member-record-rules';
import { saveRelatedParties } from '../application-actions';
import {
  isMinorOn,
  KIND_WORDS,
  relatedPartiesFormSchema,
  shareTotal,
  type PartyFormValues,
  type RelatedPartiesFormValues,
} from '../related-parties-schema';
import { DraftForm, DraftSelect, DraftTextField } from './draft-form-parts';
import { DraftWizard } from './draft-wizard';
import { useDraftForm, type DraftRef } from './use-draft-form';

const FIELD_LABELS: Record<Exclude<keyof PartyFormValues, 'kind'>, string> = {
  fullName: 'Full name',
  relationship: 'Relationship',
  share: 'Share (%)',
  contact: 'Contact',
  dateOfBirth: 'Date of birth',
  identificationType: 'Identification document',
  identificationNumber: 'Identification number',
  guardianName: "Guardian's name",
  guardianContact: "Guardian's contact",
};
type FieldPart = keyof typeof FIELD_LABELS;
type PartyField = `parties.${number}.${FieldPart}`;

/** A nominee has nine fields, more than one form holds: who they are, then what they receive. */
const PERSON_PART: readonly FieldPart[] = [
  'fullName',
  'relationship',
  'dateOfBirth',
  'identificationType',
  'identificationNumber',
  'guardianName',
  'guardianContact',
];
const SHARE_PART: readonly FieldPart[] = ['share', 'contact'];
const EVERYTHING_BUT_A_SHARE: readonly FieldPart[] = [
  'fullName',
  'relationship',
  'contact',
  ...PERSON_PART.slice(2),
];

const DOCUMENTS = ['NATIONAL_ID', 'PASSPORT', 'BIRTH_CERTIFICATE'].map((value) => ({
  value,
  label: identifierTypeLabel(value),
}));

const isGuardianRefusal = (
  result: ActionResult | null | undefined,
): result is Extract<ActionResult, { ok: false }> =>
  Boolean(result && !result.ok && result.code === 'member.guardian_required');

interface PartyFieldsProps {
  control: Control<RelatedPartiesFormValues>;
  index: number;
  parts: readonly FieldPart[];
  today: string;
  /** The platform found this nominee to be under eighteen where the page did not. */
  askGuardian: boolean;
}

function PartyFields({ control, index, parts, today, askGuardian }: PartyFieldsProps) {
  const parties = useWatch({ control, name: 'parties' });
  const party = parties[index];
  const [storedDocument] = useState(party?.identificationType);
  const nominee = party?.kind === 'NOMINEE';
  const minor = nominee && isMinorOn(party.dateOfBirth, today);
  const asked =
    minor ||
    (nominee && askGuardian) ||
    Boolean(party?.guardianName) ||
    Boolean(party?.guardianContact);
  // Kept once shown: a field that is being cleared must not leave the page under the person.
  const [guarded, setGuarded] = useState(asked);
  if (asked && !guarded) setGuarded(true);
  const others = parties.filter((other, at) => at !== index && other.kind === 'NOMINEE');

  const field = <P extends FieldPart>(part: P) => ({
    control,
    name: `parties.${index}.${part}` as const,
    label: FIELD_LABELS[part],
  });
  const shown = {
    fullName: () => <DraftTextField {...field('fullName')} required maxLength={200} />,
    relationship: () => (
      <DraftTextField
        {...field('relationship')}
        required
        maxLength={60}
        help="How they are related to the applicant, such as spouse or daughter."
      />
    ),
    share: () => (
      <DraftTextField
        {...field('share')}
        required
        maxLength={6}
        help={
          others.length === 0
            ? 'Of what the member leaves, such as 50 or 33.33.'
            : `Of what the member leaves. The other nominees have ${shareTotal(others)}%.`
        }
      />
    ),
    contact: () => (
      <DraftTextField
        {...field('contact')}
        required={nominee}
        maxLength={200}
        help={`${nominee ? '' : 'Optional. '}A phone number, an email address or a postal address.`}
      />
    ),
    dateOfBirth: () => <DraftTextField {...field('dateOfBirth')} required={nominee} type="date" />,
    identificationType: () => (
      <DraftSelect
        {...field('identificationType')}
        options={withCurrent(DOCUMENTS, storedDocument)}
      />
    ),
    identificationNumber: () =>
      party?.identificationType ? (
        <DraftTextField {...field('identificationNumber')} required maxLength={40} />
      ) : null,
    guardianName: () =>
      guarded ? (
        <DraftTextField
          {...field('guardianName')}
          required={minor}
          maxLength={200}
          help={nominee ? 'Needed for a nominee under 18.' : undefined}
        />
      ) : null,
    guardianContact: () =>
      guarded ? (
        <DraftTextField
          {...field('guardianContact')}
          required={minor}
          maxLength={200}
          help={nominee ? 'Needed for a nominee under 18.' : undefined}
        />
      ) : null,
  } satisfies Record<FieldPart, () => ReactNode>;

  return parts.map((part) => <Fragment key={part}>{shown[part]()}</Fragment>);
}

interface RelatedPartyFormProps {
  draft: DraftRef;
  /** Everybody, as the platform replaces them together, with a blank person at the end when adding. */
  defaults: RelatedPartiesFormValues;
  /** The one person this form is about. */
  index: number;
  /** A stored nominee is edited one part at a time; without it a nominee is both parts, in steps. */
  part?: 'person' | 'share';
  /** The business date as `yyyy-mm-dd`, or today where it can't be read. */
  today: string;
  contextOrganisationId?: string;
}

export function RelatedPartyForm({
  draft,
  defaults,
  index,
  part,
  today,
  contextOrganisationId,
}: RelatedPartyFormProps) {
  const kind = defaults.parties[index]?.kind ?? 'NEXT_OF_KIN';
  const inSteps = kind === 'NOMINEE' && part === undefined;
  const parts =
    kind !== 'NOMINEE'
      ? EVERYTHING_BUT_A_SHARE
      : part === 'person'
        ? PERSON_PART
        : part === 'share'
          ? SHARE_PART
          : [...PERSON_PART, ...SHARE_PART];
  const nameOf = (field: FieldPart): PartyField => `parties.${index}.${field}`;
  const labelsOf = (fields: readonly FieldPart[]): Partial<Record<PartyField, string>> =>
    Object.fromEntries(fields.map((field) => [nameOf(field), FIELD_LABELS[field]]));

  const form = useForm<RelatedPartiesFormValues>({
    resolver: zodResolver(relatedPartiesFormSchema(today, index)),
    defaultValues: defaults,
  });
  const { control, getFieldState, trigger } = form;
  useUnsavedForm(control);
  const action: FormAction = async (previous, formData) => {
    formData.set('own', String(index));
    const result = await saveRelatedParties(previous, formData);
    // The refusal names nobody (MG-8), but the person on the page is the only one who changed.
    return isGuardianRefusal(result)
      ? { ...result, fieldErrors: { [nameOf('guardianName')]: "Enter the guardian's name." } }
      : result;
  };
  const state = useDraftForm(form, {
    action,
    labels: labelsOf(parts),
    draft,
    contextOrganisationId,
  });

  const fields = parts.map(nameOf);
  const latest = useRef(fields);
  useEffect(() => {
    latest.current = fields;
  });
  const values = useWatch({ control, name: 'parties' });
  // A birth date and a document decide other fields' errors, so each change checks again the ones
  // already shown, and no field that has none.
  useEffect(() => {
    const wrong = latest.current.filter((name) => {
      const { error } = getFieldState(name);
      return error && error.type !== 'server';
    });
    if (wrong.length > 0) void trigger(wrong);
  }, [values, getFieldState, trigger]);

  const content = (shown: readonly FieldPart[]) => (
    <PartyFields
      control={control}
      index={index}
      parts={shown}
      today={today}
      askGuardian={isGuardianRefusal(state.failure)}
    />
  );
  // A change gives a person a new id, so the way back is the tab and not this page's own address.
  const back = {
    cancelHref: `/members/${draft.memberId}/related-parties`,
    reloadHref: `/members/${draft.memberId}/related-parties`,
    reloadLabel: 'See who is recorded',
  };
  const adding = `Add ${KIND_WORDS[kind].one}`;

  if (inSteps) {
    return (
      <DraftWizard
        label={adding}
        form={form}
        state={state}
        steps={[
          {
            label: 'The nominee',
            helper: 'Who they are',
            labels: labelsOf(PERSON_PART),
            content: content(PERSON_PART),
          },
          {
            label: 'Share and contact',
            helper: 'What they receive',
            labels: labelsOf(SHARE_PART),
            content: content(SHARE_PART),
          },
        ]}
        submitLabel={adding}
        {...back}
      />
    );
  }
  const isNew = defaults.parties[index]?.fullName === '';
  return (
    <DraftForm state={state} submitLabel={isNew ? adding : 'Save changes'} {...back}>
      {content(parts)}
    </DraftForm>
  );
}
