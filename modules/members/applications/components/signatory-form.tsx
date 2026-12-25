'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type Control, type FieldValues, type Path } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { MANDATE_RULES, mandateLabel } from '../../record/signatories-rules';
import { saveMandateRule, saveSignatory } from '../application-actions';
import {
  mandateFormSchema,
  signatoryFormSchema,
  type MandateFormValues,
  type SignatoryFormValues,
} from '../signatories-schema';
import { DraftForm, DraftSelect, DraftTextField } from './draft-form-parts';
import { SignatoryFinder } from './signatory-finder';
import { useDraftForm, type DraftRef } from './use-draft-form';

const RULE_LABEL = 'Who has to sign';
const RULE_OPTIONS = MANDATE_RULES.map((value) => ({ value, label: mandateLabel(value) }));

function RuleField<V extends FieldValues>({
  control,
  name,
  joint,
}: {
  control: Control<V>;
  name: Path<V>;
  joint: boolean;
}) {
  return (
    <DraftSelect
      control={control}
      name={name}
      label={RULE_LABEL}
      required
      options={RULE_OPTIONS}
      help={
        joint
          ? 'For everything done in the name of this member. A joint account always needs two holders.'
          : 'For everything done in the name of this member.'
      }
    />
  );
}

interface FormProps<V> {
  draft: DraftRef;
  defaults: V;
  /** A joint account, which needs two holders whatever its rule. */
  joint: boolean;
  contextOrganisationId: string;
}

const waysOut = ({ memberId }: DraftRef) => {
  const tab = `/members/${memberId}/signatories`;
  return { cancelHref: tab, reloadHref: tab, reloadLabel: 'See what is recorded' };
};

/** A new signatory, with the rule when none is chosen yet; or the role of a recorded one. */
export function SignatoryForm({
  draft,
  defaults,
  joint,
  adding,
  contextOrganisationId,
}: FormProps<SignatoryFormValues> & { adding: boolean }) {
  const form = useForm<SignatoryFormValues>({
    resolver: zodResolver(signatoryFormSchema),
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const asksRule = !RULE_OPTIONS.some(({ value }) => value === defaults.mandateRule);
  const state = useDraftForm(form, {
    action: saveSignatory,
    labels: {
      ...(adding && { memberId: 'Find the person' }),
      role: 'Role',
      ...(asksRule && { mandateRule: RULE_LABEL }),
    },
    draft,
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel={adding ? 'Add signatory' : 'Save changes'}
      {...waysOut(draft)}
    >
      {adding && (
        <SignatoryFinder control={control} contextOrganisationId={contextOrganisationId} />
      )}
      <DraftTextField
        control={control}
        name="role"
        label="Role"
        required
        maxLength={60}
        help={joint ? 'Such as Holder.' : 'Such as Chairperson, Treasurer or Director.'}
      />
      {asksRule && <RuleField control={control} name="mandateRule" joint={joint} />}
    </DraftForm>
  );
}

export function MandateForm({
  draft,
  defaults,
  joint,
  contextOrganisationId,
}: FormProps<MandateFormValues>) {
  const form = useForm<MandateFormValues>({
    resolver: zodResolver(mandateFormSchema),
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: saveMandateRule,
    labels: { mandateRule: RULE_LABEL },
    draft,
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Save changes" {...waysOut(draft)}>
      <RuleField control={control} name="mandateRule" joint={joint} />
    </DraftForm>
  );
}
