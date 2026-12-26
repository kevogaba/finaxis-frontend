'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useFormState, useWatch } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { DraftTextField } from '../../applications/components/draft-form-parts';
import type { DraftStep } from '../../applications/components/draft-wizard';
import {
  EVERYTHING_BUT_A_SHARE,
  FIELD_LABELS,
  PartyFields,
  useRecheck,
  type FieldPart,
  type PartyField,
} from '../../applications/components/related-party-form';
import {
  KIND_WORDS,
  NOMINEE_PARTS,
  relatedPartiesFormSchema,
  type NomineePart,
  type PartyKind,
  type RelatedPartiesFormValues,
} from '../../applications/related-parties-schema';
import { withKept } from '../kept';
import { proposeParty } from '../set-change-actions';
import { SetChangeFrame, type SetChangeForm } from './set-change-frame';

type Step = DraftStep<RelatedPartiesFormValues>;
const STEP_FIELDS = 8;

interface PartyChangeFormProps extends SetChangeForm {
  kind: PartyKind;
  /** Everybody who will be recorded, with what the record hides of them blank. */
  defaults: RelatedPartiesFormValues;
  /** The person this form is about, or -1 when they are taken off. */
  index: number;
  /** A recorded nominee is changed one part at a time. */
  part?: NomineePart;
  /** What is hidden of that person, as the record shows it. */
  masks?: Partial<Record<FieldPart, string>>;
  /** Who is taken off. */
  name?: string;
  /** The business date as `yyyy-mm-dd`, or today where it can't be read. */
  today: string;
  country: string;
}

/** One next of kin, nominee or beneficiary of an admitted member: added, changed or taken off. The
 * nominees' shares are changed together, because a member's always come to 100.00. */
export function PartyChangeForm({
  kind,
  defaults,
  index,
  part,
  masks,
  name = 'This person',
  today,
  country,
  ...set
}: PartyChangeFormProps) {
  const removes = index === -1;
  const shares = kind === 'NOMINEE' && part !== 'person';
  const form = useForm<RelatedPartiesFormValues>({
    resolver: zodResolver(
      withKept(relatedPartiesFormSchema(today, index, country, part, shares), set.kept, country),
    ),
    defaultValues: { ...defaults, kept: set.kept.map(() => '') },
  });
  const { control } = form;
  useUnsavedForm(control);
  const parties = useWatch({ control, name: 'parties' });
  // The platform's own date decides who is under eighteen, and it says so at this field.
  const { errors } = useFormState({ control });
  const askGuardian = errors.parties?.[index]?.guardianName !== undefined;
  const { one } = KIND_WORDS[kind];
  const nameAt = (at: number) =>
    [parties[at]?.fullName.trim(), 'the new nominee'].find(Boolean) ?? '';

  const fieldsOf = (parts: readonly FieldPart[]): Step => ({
    label: `The ${one}`,
    helper: 'Who they are',
    labels: Object.fromEntries(
      parts.map((field) => [`parties.${String(index)}.${field}`, FIELD_LABELS[field]]),
    ),
    content: (
      <PartyFields
        control={control}
        index={index}
        parts={parts}
        today={today}
        askGuardian={askGuardian}
        masks={masks}
      />
    ),
  });
  const steps: Step[] = [];
  if (!removes && kind !== 'NOMINEE') steps.push(fieldsOf(EVERYTHING_BUT_A_SHARE));
  if (!removes && kind === 'NOMINEE' && part !== 'share') {
    steps.push(fieldsOf(NOMINEE_PARTS.person));
  }
  if (shares) {
    const nominees = parties.flatMap((party, at) => (party.kind === 'NOMINEE' ? [at] : []));
    const contact = removes ? null : fieldsOf(['contact']);
    // The last share is where the total is checked, so it is the last field of the last step.
    for (let from = 0; from < nominees.length;) {
      const first = from === 0 && contact !== null;
      const shown = nominees.slice(from, from + STEP_FIELDS - (first ? 1 : 0));
      const labels = shown.map((at): [PartyField, string] => [
        `parties.${at}.share`,
        `Share of ${nameAt(at)} (%)`,
      ]);
      steps.push({
        label: first ? 'Contact and shares' : 'Shares',
        helper: 'What each nominee receives',
        labels: { ...(first && contact.labels), ...Object.fromEntries(labels) },
        content: (
          <>
            {first && contact.content}
            {labels.map(([field, label]) => (
              <DraftTextField
                key={field}
                control={control}
                name={field}
                label={label}
                required
                maxLength={6}
                help="Of what the member leaves. All the shares come to 100."
              />
            ))}
          </>
        ),
      });
      from += shown.length;
    }
  }
  useRecheck(
    form,
    steps.flatMap(({ labels }) => Object.keys(labels) as PartyField[]),
  );
  return (
    <SetChangeFrame
      {...set}
      label={removes ? `Remove ${one}` : `${set.entryId ? 'Edit' : 'Add'} ${one}`}
      form={form}
      action={proposeParty}
      removes={removes ? name : undefined}
      sent={{
        own: String(index),
        ...(part && { part }),
        ...(shares && { shares: '1' }),
      }}
      tab={`/members/${set.draft.memberId}/related-parties`}
      country={country}
      steps={steps}
    />
  );
}
