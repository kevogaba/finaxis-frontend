'use client';

import {
  startTransition,
  useActionState,
  useEffect,
  useMemo,
  useState,
  type SyntheticEvent,
} from 'react';
import { unstable_rethrow } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { WizardForm } from '@/components/data-display/wizard-form';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { amendAppropriationAction, createAppropriationAction } from '../appropriation-actions';
import {
  appropriationFormSchemaFor,
  blankAppropriation,
  type AppropriationFormValues,
} from '../appropriation-form-schema';
import { APPROPRIATION_SECTIONS, type AppropriationSection } from '../appropriation-sections';
import type { TransferAccount } from '../transfer-account';
import type { AppropriationLimits } from '../appropriation-contract';
import { AppropriationLinesFields } from './appropriation-lines-fields';
import { AppropriationYearFields } from './appropriation-year-fields';
import { UNSUITABLE } from './reserve-account-field';

const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

const STEPS: readonly AppropriationSection[] = ['year', 'lines'];
/** The fields a refusal or a check can be about, by the part they are in. */
const fieldsOf = (section: AppropriationSection): readonly (keyof AppropriationFormValues)[] =>
  APPROPRIATION_SECTIONS[section].fields;
const stepOf = (errors: Partial<Record<string, unknown>>) =>
  STEPS.findIndex((section) => fieldsOf(section).some((name) => errors[name] !== undefined));

interface AppropriationFormProps {
  /** Edit: the draft being changed, at the version the page read, and the part the form shows. */
  draft?: { id: string; rowVersion: number; section: AppropriationSection };
  initial?: AppropriationFormValues;
  accounts: readonly TransferAccount[];
  truncated: boolean;
  /** Null when the reader can't see it. */
  currency: string | null;
  /** What the draft is measured against, when it is one that was read. */
  limits?: AppropriationLimits | null;
  cancelHref: string;
  contextOrganisationId?: string;
}

/**
 * Create a draft in two steps, or change one part of it. A save replaces the whole draft, so the
 * part a form doesn't show is sent back as it was read. One idempotency key per mount.
 */
export function AppropriationForm({
  draft,
  initial,
  accounts,
  truncated,
  currency,
  limits = null,
  cancelHref,
  contextOrganisationId,
}: AppropriationFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [active, setActive] = useState(0);
  const schema = useMemo(() => appropriationFormSchemaFor(currency), [currency]);
  const form = useForm<AppropriationFormValues>({
    resolver: zodResolver(schema),
    defaultValues: initial ?? blankAppropriation(),
  });
  const { control, handleSubmit, setError, trigger } = form;
  const { errors } = form.formState;
  useUnsavedForm(control);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await (draft
          ? amendAppropriationAction(draft.id, previous, formData)
          : createAppropriationAction(previous, formData));
      } catch (caught) {
        // A redirect() (the success path) must keep propagating (AGENTS.md's reducer rule).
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

  // React's "previous value" pattern (as the tenant wizard's): the step that holds the refused field
  // is on the page before the effect gives that field the focus.
  const [seenFailure, setSeenFailure] = useState(failure);
  if (failure !== seenFailure) {
    setSeenFailure(failure);
    const target = stepOf(failure?.fieldErrors ?? {});
    if (target !== -1) setActive(target);
  }

  useEffect(() => {
    if (!failure) return;
    applyFieldErrors(
      setError,
      failure.fieldErrors,
      STEPS.flatMap((section) => fieldsOf(section)),
    );
  }, [failure, setError]);

  const onValid = (values: AppropriationFormValues) => {
    const unsuitable = (id: string) =>
      accounts.some((account) => account.id === id && account.state === 'unsuitable');
    const transfer = values.transfers.findIndex(({ accountId }) => unsuitable(accountId));
    const purpose = (['dividendAccountId', 'depositInterestAccountId'] as const).find((name) =>
      unsuitable(values[name]),
    );
    const wrong = transfer === -1 ? purpose : (`transfers.${transfer}.accountId` as const);
    if (draft?.section !== 'year' && wrong !== undefined) {
      setError(wrong, { message: UNSUITABLE }, { shouldFocus: true });
      return;
    }
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    if (draft) formData.set('rowVersion', String(draft.rowVersion));
    formData.set('valuesJson', JSON.stringify(values));
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };
  const save = handleSubmit(onValid, (invalid) => {
    // Continue checked every step, so this only moves for a value that has changed since.
    const target = stepOf(invalid);
    if (target !== -1) setActive(target);
  });

  const section = draft?.section ?? STEPS[active] ?? 'year';
  // What is wrong with the part this form doesn't show has no field here to say it on.
  const elsewhere =
    draft &&
    STEPS.filter((other) => other !== section)
      .flatMap((other) => fieldsOf(other))
      .map((name) => errors[name]?.message)
      .find((message) => message !== undefined);
  const alerts = (failure !== null || elsewhere !== undefined) && (
    <Alert severity="error">
      {elsewhere ?? failure?.formError}
      {failure?.requestId && ` Reference: ${failure.requestId}`}
    </Alert>
  );
  const fields = (
    <Box sx={{ maxWidth: 640, display: 'grid', gap: 4 }}>
      {section === 'year' ? (
        <AppropriationYearFields form={form} />
      ) : (
        <AppropriationLinesFields
          form={form}
          accounts={accounts}
          truncated={truncated}
          currency={currency}
          limits={limits}
          pending={pending}
          headingLevel={draft ? 'h2' : 'h3'}
        />
      )}
    </Box>
  );

  if (!draft) {
    const onSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
      if (active === STEPS.length - 1) {
        void save(event);
        return;
      }
      event.preventDefault();
      void trigger([...fieldsOf(section)], { shouldFocus: true }).then((valid) => {
        if (valid) setActive(active + 1);
      });
    };
    return (
      <WizardForm
        label="New appropriation"
        steps={STEPS.map((step) => APPROPRIATION_SECTIONS[step])}
        active={active}
        onSubmit={onSubmit}
        onBack={() => {
          setActive(active - 1);
        }}
        cancelHref={cancelHref}
        submitLabel="Create draft"
        pending={pending}
        alerts={alerts}
      >
        {fields}
      </WizardForm>
    );
  }

  return (
    <Box
      component="form"
      method="post"
      noValidate
      onSubmit={(event) => {
        void save(event);
      }}
      sx={{ p: 4.5, maxWidth: 640, display: 'grid', gap: 4 }}
    >
      {alerts}
      {fields}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={cancelHref} variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" loading={pending}>
          Save changes
        </Button>
      </Box>
    </Box>
  );
}
