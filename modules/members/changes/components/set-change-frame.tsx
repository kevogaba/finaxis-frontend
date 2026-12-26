'use client';

import Alert from '@mui/material/Alert';
import type { FieldValues, Path, UseFormReturn } from 'react-hook-form';
import { SectionCard } from '@/components/data-display/section-card';
import type { FormAction } from '@/lib/api/action-result';
import {
  DraftForm,
  DraftPhoneField,
  DraftTextField,
} from '../../applications/components/draft-form-parts';
import { DraftWizard, type DraftStep } from '../../applications/components/draft-wizard';
import { useDraftForm } from '../../applications/components/use-draft-form';
import { keptSteps, type KeptValue } from '../kept';

/** What the forms of one entry of a set share. */
export interface SetChangeForm {
  draft: { memberId: string; rowVersion: number };
  /** The recorded entry; a new one without it. */
  entryId?: string;
  /** Every hidden value that stays, which the platform has to be told again (MG-21). */
  kept: readonly KeptValue[];
  contextOrganisationId?: string;
}

interface SetChangeFrameProps<V extends FieldValues> extends SetChangeForm {
  /** Names the form, e.g. "Add nominee". */
  label: string;
  /** Its owner holds its unsaved changes. */
  form: UseFormReturn<V>;
  action: FormAction;
  /** The entry's own steps; none when it is only taken off. */
  steps: readonly DraftStep<V>[];
  /** What is taken off, e.g. "The passport". */
  removes?: string;
  sent?: Readonly<Record<string, string>>;
  /** The record's tab that shows the set. */
  tab: string;
  country?: string;
}

/**
 * A change to one entry of a set that hides values: the entry's own fields, then each hidden value
 * that stays, typed again, at most eight fields to a step. One step alone is a plain form.
 */
export function SetChangeFrame<V extends FieldValues>({
  label,
  form,
  action,
  steps: own,
  removes,
  sent = {},
  tab,
  country = '',
  draft,
  entryId,
  kept,
  contextOrganisationId,
}: SetChangeFrameProps<V>) {
  const { control } = form;
  const placed = keptSteps(kept.map((value, index) => ({ ...value, index })));
  const again = placed.map((values, at): DraftStep<V> => {
    const nameOf = (index: number) => `kept.${String(index)}` as Path<V>;
    return {
      label: placed.length === 1 ? 'What stays' : `What stays (${String(at + 1)})`,
      helper: 'Type the hidden values again',
      labels: Object.fromEntries(
        values.map((value) => [nameOf(value.index), value.label]),
      ) as Partial<Record<Path<V>, string>>,
      content: (
        <>
          <Alert severity="info" role="note">
            A change says everything that is recorded here, and part of it is hidden. Type each of
            these again as it is on record. Leaving this page changes nothing.
          </Alert>
          {values.map(({ index, label: name, mask, as }) => {
            const field = {
              control,
              name: nameOf(index),
              label: name,
              required: true,
              help: `On record: ${mask}.`,
            };
            return as === 'phone' ? (
              <DraftPhoneField key={index} {...field} country={country} />
            ) : (
              <DraftTextField key={index} {...field} maxLength={254} />
            );
          })}
        </>
      ),
    };
  });
  const steps = [...own, ...again];
  const labels = Object.assign({}, ...steps.map((step) => step.labels)) as DraftStep<V>['labels'];
  const state = useDraftForm(form, {
    action,
    labels,
    draft: { ...draft, proposes: true },
    sent: { ...sent, ...(entryId && { entryId }), ...(removes && { removes: '1' }) },
    contextOrganisationId,
  });
  const told = removes && (
    <Alert severity="info" role="note">
      {removes} is taken off the record once a second person approves it.
    </Alert>
  );
  const frame = {
    state,
    submitLabel: label,
    cancelHref: tab,
    reloadHref: tab,
    reloadLabel: 'See what is recorded',
  };
  const [first, ...rest] = steps;
  if (rest.length === 0) {
    return (
      <SectionCard title={first?.label ?? label}>
        <DraftForm {...frame}>
          {told}
          {first?.content}
        </DraftForm>
      </SectionCard>
    );
  }
  return (
    <DraftWizard
      label={label}
      form={form}
      steps={steps.map((step, index) =>
        index === 0 && told
          ? {
              ...step,
              content: (
                <>
                  {told}
                  {step.content}
                </>
              ),
            }
          : step,
      )}
      {...frame}
    />
  );
}
