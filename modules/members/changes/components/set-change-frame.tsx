'use client';

import Alert from '@mui/material/Alert';
import type { FieldValues, UseFormReturn } from 'react-hook-form';
import { SectionCard } from '@/components/data-display/section-card';
import type { FormAction } from '@/lib/api/action-result';
import { DraftForm } from '../../applications/components/draft-form-parts';
import { DraftWizard, type DraftStep } from '../../applications/components/draft-wizard';
import { useDraftForm } from '../../applications/components/use-draft-form';

/** What the forms of one entry of a set share. */
export interface SetChangeForm {
  draft: { memberId: string; rowVersion: number };
  /** The recorded entry; a new one without it. */
  entryId?: string;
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
}

/** A change to one entry of a set, in the entry's own steps. One step alone is a plain form. */
export function SetChangeFrame<V extends FieldValues>({
  label,
  form,
  action,
  steps,
  removes,
  sent = {},
  tab,
  draft,
  entryId,
  contextOrganisationId,
}: SetChangeFrameProps<V>) {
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
