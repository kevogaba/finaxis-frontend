'use client';

import {
  startTransition,
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  type SyntheticEvent,
  type ReactNode,
} from 'react';
import { unstable_rethrow } from 'next/navigation';
import { useForm, type FieldErrors, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import { WizardForm, type WizardStep } from '@/components/data-display/wizard-form';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import type { AccountOption } from '../account-options';
import {
  HEADER_FIELDS,
  LINE_FIELDS,
  journalFormSchemaFor,
  type JournalFormValues,
} from '../journal-form-schema';
import { amendManualJournalAction, createManualJournalAction } from '../journal-actions';
import { JournalHeaderStep } from './journal-header-step';
import { JournalLinesStep, hasLinesError } from './journal-lines-step';
import { JournalReviewStep } from './journal-review-step';

/** Mirrors the other wizards: a failure the server did not name keeps its input and key. */
const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

const HEADER = 0;
const LINES = 1;
const REVIEW = 2;

interface JournalStep extends WizardStep {
  fields: readonly (keyof JournalFormValues)[];
}

const REVIEW_STEP: JournalStep = { label: 'Review', helper: 'Check and save', fields: [] };
const STEPS: readonly JournalStep[] = [
  { label: 'Header', helper: 'Title, reason and dates', fields: HEADER_FIELDS },
  { label: 'Lines', helper: 'Accounts and amounts', fields: LINE_FIELDS },
  REVIEW_STEP,
];

const LABELS: Record<string, string> = {
  title: 'Title',
  narrative: 'Reason',
  externalReference: 'External reference',
  transactionDate: 'Transaction date',
  valueDate: 'Value date',
  postingDate: 'Posting date',
  lines: 'Lines',
};

const FIELDS: readonly (keyof JournalFormValues)[] = [...HEADER_FIELDS, ...LINE_FIELDS];
const HEADER_SET = new Set<string>(HEADER_FIELDS);

/** The step a server field belongs to: a line's field is on the Lines step. Null for a non-field. */
function stepFor(key: string): number | null {
  if (key === 'lines' || key.startsWith('lines.')) return LINES;
  return HEADER_SET.has(key) ? HEADER : null;
}

/**
 * The server's field errors as the form names them. A line's own field (`lines.0.amount`) has no
 * control of its own here, so it lands on the array, where the Lines step shows it.
 */
function mapFieldErrors(fieldErrors: Partial<Record<string, string>>): Record<string, string> {
  const mapped: Record<string, string> = {};
  for (const [key, message] of Object.entries(fieldErrors)) {
    if (message !== undefined && !key.startsWith('lines.')) mapped[key] = message;
  }
  const lineMessage = Object.entries(fieldErrors).find(
    ([key, message]) => key.startsWith('lines.') && message !== undefined,
  )?.[1];
  const linesMessage = fieldErrors.lines ?? lineMessage;
  if (linesMessage !== undefined) mapped.lines = linesMessage;
  return mapped;
}

/** Whether a field carries an error (the lines array, by its own message or a line's error). */
function isInvalid(errors: FieldErrors<JournalFormValues>, name: keyof JournalFormValues): boolean {
  if (name === 'lines') return hasLinesError(errors.lines);
  return errors[name] !== undefined;
}

/** The bare problem code, with or without the `accounting.` prefix. */
function bareCode(code: string | null): string | null {
  if (code === null) return null;
  return code.startsWith('accounting.') ? code.slice('accounting.'.length) : code;
}

interface JournalWizardProps {
  mode: 'create' | 'edit';
  /** Edit only: the journal being amended. */
  journalId?: string;
  /** Edit only: the row version the page read, sent so a stale save is refused (R12). */
  rowVersion?: number;
  /** Create's empty journal, or the draft an edit starts from (`formValuesFromJournal`). */
  defaults: JournalFormValues;
  options: readonly AccountOption[];
  truncated: boolean;
  functionalCurrency: string | null;
  /** Create only: the branch the journal is recorded for, named read-only (R3). */
  branchLabel?: string;
  cancelHref: string;
  /** I2: the organisation the page rendered for, appended to the submit. */
  contextOrganisationId?: string;
}

/**
 * Create and edit a manual journal's draft (R11): one React Hook Form across three steps. Continue
 * validates the step's fields (the Lines step also refuses an unbalanced pair, R10); Save draft
 * submits everything with the key minted on mount, so a retry replays. A server field error returns
 * to its step.
 */
export function JournalWizard({
  mode,
  journalId,
  rowVersion,
  defaults,
  options,
  truncated,
  functionalCurrency,
  branchLabel,
  cancelHref,
  contextOrganisationId,
}: JournalWizardProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [active, setActive] = useState(HEADER);
  // After a refused Continue: the step's error summary.
  const [attempted, setAttempted] = useState(false);
  // A failure's Alert stays until the user moves to another step.
  const [failureShown, setFailureShown] = useState(false);
  const failureRef = useRef<HTMLDivElement>(null);
  const schema = useMemo(() => journalFormSchemaFor(functionalCurrency), [functionalCurrency]);
  const {
    control,
    handleSubmit,
    trigger,
    getValues,
    setValue,
    setError,
    formState: { errors },
  } = useForm<JournalFormValues>({
    // The schema reads an omitted external reference as '' (its transform), so its input type is
    // looser than the form's values; the form always holds the string, so the resolver is typed to it.
    resolver: zodResolver(schema) as Resolver<JournalFormValues>,
    defaultValues: defaults,
    mode: 'onSubmit',
    reValidateMode: 'onSubmit',
  });
  useUnsavedForm(control);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        if (mode === 'create') return await createManualJournalAction(previous, formData);
        if (journalId === undefined) {
          return {
            ok: false,
            formError: SUBMIT_FAILED,
            fieldErrors: {},
            code: 'network_error',
            requestId: null,
          };
        }
        return await amendManualJournalAction(journalId, previous, formData);
      } catch (caught) {
        // Success is the action's redirect(), which must keep propagating.
        unstable_rethrow(caught);
        return {
          ok: false,
          formError: SUBMIT_FAILED,
          fieldErrors: {},
          code: 'network_error',
          requestId: null,
        };
      }
    },
    null,
  );
  const failure = state && !state.ok ? state : null;

  // React's "previous value" pattern (as the tenant wizard's): a new failure moves the wizard to the
  // first step holding one of its field errors in the same render, never from an effect.
  const [seenFailure, setSeenFailure] = useState(failure);
  if (failure !== seenFailure) {
    setSeenFailure(failure);
    if (failure) {
      const targets = Object.keys(failure.fieldErrors)
        .filter((key) => failure.fieldErrors[key] !== undefined)
        .map(stepFor)
        .filter((step): step is number => step !== null);
      if (targets.length > 0) setActive(Math.min(...targets));
      setAttempted(false);
      setFailureShown(true);
    }
  }

  // From an effect, as the tenant wizard does: RHF's setError commits outside the action's transition.
  // With no field to take focus, the Alert does, so the failure isn't lost.
  useEffect(() => {
    if (!failure) return;
    const mapped = mapFieldErrors(failure.fieldErrors);
    applyFieldErrors(setError, mapped, FIELDS);
    if (!FIELDS.some((name) => mapped[name] !== undefined)) failureRef.current?.focus();
  }, [failure, setError]);

  const goTo = (step: number) => {
    setActive(step);
    setAttempted(false);
    setFailureShown(false);
  };
  const current = STEPS[active] ?? REVIEW_STEP;
  const onReview = active === REVIEW;

  const onValid = (values: JournalFormValues) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    if (journalId !== undefined) formData.set('journalId', journalId);
    if (rowVersion !== undefined) formData.set('rowVersion', String(rowVersion));
    formData.set('title', values.title);
    formData.set('narrative', values.narrative);
    formData.set('externalReference', values.externalReference);
    formData.set('transactionDate', values.transactionDate);
    formData.set('valueDate', values.valueDate);
    formData.set('postingDate', values.postingDate);
    formData.set('linesJson', JSON.stringify(values.lines));
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

  // Defensive: Continue validated every step, so this only catches a value changed since.
  const onInvalid = (invalid: FieldErrors<JournalFormValues>) => {
    const target = STEPS.findIndex((step) => step.fields.some((name) => isInvalid(invalid, name)));
    goTo(target === -1 ? HEADER : target);
    setAttempted(true);
  };

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    if (onReview) {
      void handleSubmit(onValid, onInvalid)(event);
      return;
    }
    event.preventDefault();
    void trigger([...current.fields], { shouldFocus: true }).then((valid) => {
      if (valid) goTo(active + 1);
      else setAttempted(true);
    });
  };

  const stepErrors = attempted
    ? current.fields.filter((name) => isInvalid(errors, name)).map((name) => LABELS[name])
    : [];
  const visibleFailure = failureShown && !pending ? failure : null;
  const stale = visibleFailure !== null && bareCode(visibleFailure.code) === 'manual_journal_stale';

  let alerts: ReactNode;
  if (visibleFailure || stepErrors.length > 0) {
    alerts = (
      <>
        {visibleFailure && (
          <Alert ref={failureRef} tabIndex={-1} severity="error">
            {visibleFailure.formError}
            {stale && journalId !== undefined && (
              <>
                {' '}
                <NextLink href={`/accounting/manual-journals/${journalId}/edit`}>
                  Reload draft
                </NextLink>
              </>
            )}
            {visibleFailure.requestId && ` Reference: ${visibleFailure.requestId}`}
          </Alert>
        )}
        {stepErrors.length > 0 && (
          <Alert severity="error">{`Check these fields: ${stepErrors.join(', ')}.`}</Alert>
        )}
      </>
    );
  }

  const values = onReview ? getValues() : null;

  return (
    <WizardForm
      label={mode === 'edit' ? 'Edit manual journal' : 'New manual journal'}
      steps={STEPS}
      active={active}
      onSubmit={onSubmit}
      onBack={() => {
        goTo(active - 1);
      }}
      cancelHref={cancelHref}
      submitLabel="Save draft"
      pending={pending}
      alerts={alerts}
    >
      {active === HEADER && <JournalHeaderStep control={control} branchLabel={branchLabel} />}
      {active === LINES && (
        <JournalLinesStep
          control={control}
          setValue={setValue}
          trigger={trigger}
          errors={errors}
          options={options}
          truncated={truncated}
          functionalCurrency={functionalCurrency}
        />
      )}
      {values && (
        <JournalReviewStep
          values={values}
          options={options}
          functionalCurrency={functionalCurrency}
          branchLabel={branchLabel}
          pending={pending}
          onEdit={goTo}
        />
      )}
    </WizardForm>
  );
}
