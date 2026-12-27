'use client';

import { useState, type ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import type { FieldValues, Path, UseFormReturn } from 'react-hook-form';
import { WizardForm } from '@/components/data-display/wizard-form';
import { DraftFailure, PROPOSE } from './draft-form-parts';
import type { DraftFormState } from './use-draft-form';

export interface DraftStep<V extends FieldValues> {
  label: string;
  helper: string;
  /** The step's fields by their labels, at most eight. */
  labels: Partial<Record<Path<V>, string>>;
  content: ReactNode;
  /** Takes the card's whole width, for rows that hold several fields. */
  wide?: boolean;
  /** Prepares the next step from this one, once its fields are right. */
  onContinue?: () => void;
}

interface DraftWizardProps<V extends FieldValues> {
  /** Names the form, e.g. `Add addresses`. */
  label: string;
  form: UseFormReturn<V>;
  state: DraftFormState;
  steps: readonly DraftStep<V>[];
  submitLabel: string;
  cancelHref: string;
  reloadHref?: string;
  reloadLabel?: string;
}

/**
 * A section with more fields than one form holds, in steps. One React Hook Form spans them: Continue
 * checks the step's own fields, the last step saves them all, and a refusal returns to its field's
 * step. Each step is then a page of its own when what it saved is edited.
 */
export function DraftWizard<V extends FieldValues>({
  label,
  form: { formState, getFieldState, trigger },
  state,
  steps,
  submitLabel,
  cancelHref,
  reloadHref,
  reloadLabel,
}: DraftWizardProps<V>) {
  const [active, setActive] = useState(0);
  const { blocked, failure, pending, save } = state;
  const fieldsOf = (step: DraftStep<V>) => Object.keys(step.labels) as Path<V>[];

  // React's "previous value" pattern, as in the tenant draft wizard: the step that holds the refused
  // field is on the page before `useDraftForm` gives that field the focus.
  const [seenFailure, setSeenFailure] = useState(failure);
  if (failure !== seenFailure) {
    setSeenFailure(failure);
    const target = steps.findIndex((step) =>
      fieldsOf(step).some((name) => failure?.fieldErrors[name] !== undefined),
    );
    if (target !== -1) setActive(target);
  }

  const current = steps[active];
  if (!current) return null;
  const highlighted = fieldsOf(current).flatMap((name) => {
    const { error } = getFieldState(name, formState);
    return error && error.type !== 'server' ? [current.labels[name] ?? name] : [];
  });

  return (
    <WizardForm
      label={label}
      steps={steps}
      active={active}
      onSubmit={(event) => {
        event.preventDefault();
        if (state.refuseHalfTyped(event.currentTarget)) return;
        if (active === steps.length - 1) {
          save();
          return;
        }
        void trigger(fieldsOf(current), { shouldFocus: true }).then((valid) => {
          if (!valid) return;
          current.onContinue?.();
          setActive(active + 1);
        });
      }}
      onBack={() => {
        setActive(active - 1);
      }}
      cancelHref={cancelHref}
      submitLabel={state.proposes ? PROPOSE : submitLabel}
      pending={pending}
      alerts={
        ((failure || blocked) && !pending) || highlighted.length > 0 ? (
          <>
            <DraftFailure state={state} reloadHref={reloadHref} reloadLabel={reloadLabel} />
            {highlighted.length > 0 && (
              <Alert severity="error">
                Check the highlighted fields: {highlighted.join(', ')}.
              </Alert>
            )}
          </>
        ) : undefined
      }
    >
      <Box sx={{ maxWidth: current.wide ? undefined : 640, display: 'grid', gap: 4 }}>
        {current.content}
      </Box>
    </WizardForm>
  );
}
