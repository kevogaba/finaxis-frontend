'use client';

import { Fragment, useEffect, useRef, useState, type ReactNode } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch, type Control, type UseFormReturn } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { FormAction } from '@/lib/api/action-result';
import { withCurrent } from '@/lib/countries';
import { identifierTypeLabel } from '../../record/member-record-rules';
import { saveRelatedParties } from '../application-actions';
import {
  isMinorOn,
  type HeldParty,
  KIND_WORDS,
  NOMINEE_PARTS,
  relatedPartiesFormSchema,
  shareTotal,
  type NomineePart,
  type PartyFormValues,
  type RelatedPartiesFormValues,
} from '../related-parties-schema';
import { DraftForm, DraftSelect, DraftTextField, staysOnRecord } from './draft-form-parts';
import { DraftWizard } from './draft-wizard';
import { useDraftForm, type DraftRef } from './use-draft-form';

export const FIELD_LABELS: Record<Exclude<keyof PartyFormValues, 'kind'>, string> = {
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
export type FieldPart = keyof typeof FIELD_LABELS;
export type PartyField = `parties.${number}.${FieldPart}`;

const { person: PERSON_PART, share: SHARE_PART } = NOMINEE_PARTS;
export const EVERYTHING_BUT_A_SHARE: readonly FieldPart[] = [
  'fullName',
  'relationship',
  'contact',
  ...PERSON_PART.slice(2),
];

const DOCUMENTS = ['NATIONAL_ID', 'PASSPORT', 'BIRTH_CERTIFICATE'].map((value) => ({
  value,
  label: identifierTypeLabel(value),
}));

interface PartyFieldsProps {
  control: Control<RelatedPartiesFormValues>;
  index: number;
  parts: readonly FieldPart[];
  today: string;
  /** The platform found this nominee to be under eighteen where the page did not. */
  askGuardian: boolean;
  /** What is hidden of this person, as the record shows it. */
  masks?: HeldParty['masks'];
}

export function PartyFields({
  control,
  index,
  parts,
  today,
  askGuardian,
  masks = {},
}: PartyFieldsProps) {
  const parties = useWatch({ control, name: 'parties' });
  const party = parties[index];
  const [storedDocument] = useState(party?.identificationType);
  // The number on record stays only with the document it is of.
  const numberMask =
    party?.identificationType === storedDocument ? masks.identificationNumber : undefined;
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
        help="How they are related to the member, such as spouse or daughter."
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
        required={nominee && masks.contact === undefined}
        maxLength={200}
        help={
          staysOnRecord(masks.contact) ??
          `${nominee ? '' : 'Optional. '}A phone number, an email address or a postal address.`
        }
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
        <DraftTextField
          {...field('identificationNumber')}
          required={numberMask === undefined}
          maxLength={40}
          help={staysOnRecord(numberMask)}
        />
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
          help={
            staysOnRecord(masks.guardianContact) ??
            (nominee ? 'Needed for a nominee under 18.' : undefined)
          }
        />
      ) : null,
  } satisfies Record<FieldPart, () => ReactNode>;

  return parts.map((part) => <Fragment key={part}>{shown[part]()}</Fragment>);
}

/** A birth date, a document and a share decide other fields' errors, so each change checks again the
 * ones already shown, and no field that has none. */
export function useRecheck(
  { control, getFieldState, trigger }: UseFormReturn<RelatedPartiesFormValues>,
  fields: readonly PartyField[],
) {
  const latest = useRef(fields);
  useEffect(() => {
    latest.current = fields;
  });
  const values = useWatch({ control, name: 'parties' });
  useEffect(() => {
    const wrong = latest.current.filter((name) => {
      const { error } = getFieldState(name);
      return error && error.type !== 'server';
    });
    if (wrong.length > 0) void trigger(wrong);
  }, [values, getFieldState, trigger]);
}

interface RelatedPartyFormProps {
  draft: DraftRef;
  /** Everybody, as the platform replaces them together, with a blank person at the end when adding. */
  defaults: RelatedPartiesFormValues;
  /** The one person this form is about. */
  index: number;
  /** A stored nominee is edited one part at a time; without it a nominee is both parts, in steps. */
  part?: NomineePart;
  /** The business date as `yyyy-mm-dd`, or today where it can't be read. */
  today: string;
  /** The institution's country, or `''`: a contact's local phone number is read in it. */
  country: string;
  contextOrganisationId?: string;
}

export function RelatedPartyForm({
  draft,
  defaults,
  index,
  part,
  today,
  country,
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
    resolver: zodResolver(relatedPartiesFormSchema(today, index, country, part)),
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const action: FormAction = async (previous, formData) => {
    formData.set('own', String(index));
    if (part) formData.set('part', part);
    return await saveRelatedParties(previous, formData);
  };
  const state = useDraftForm(form, {
    action,
    labels: labelsOf(parts),
    draft,
    contextOrganisationId,
  });

  const fields = parts.map(nameOf);
  useRecheck(form, fields);

  const content = (shown: readonly FieldPart[]) => (
    <PartyFields
      control={control}
      index={index}
      parts={shown}
      today={today}
      askGuardian={state.failure?.fieldErrors[nameOf('guardianName')] !== undefined}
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
