'use client';

import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { formatBusinessDate } from '@/lib/format';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult, FormAction } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { nextBusinessDateIso } from '@/lib/business-date';
import { proposeClosure } from '../business-calendar-actions';
import {
  closureFormSchema,
  INSTITUTION_SCOPE,
  type ClosureFormValues,
} from '../business-calendar-form-rules';
import type { ProposalScope } from '../business-calendar-rules';

/** The fields the server can name a failure on (the form's own, in order). */
const FIELDS = ['scope', 'closureDate', 'reason'] as const;

const FIELD_LABELS: Record<(typeof FIELDS)[number], string> = {
  scope: 'Scope',
  closureDate: 'Closure date',
  reason: 'Reason',
};

/**
 * The platform's refusals of the closure date (a date not after the business date, a year out of
 * range). They name no field, so the form puts them on the closure date.
 */
const DATE_REFUSALS: readonly string[] = [
  'lifecycle.business_calendar_closure_date_not_future',
  'lifecycle.business_calendar_date_out_of_range',
];

/** Never `caught.message` (AGENTS.md, I1): an unhandled rejection may carry backend detail. */
const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

export interface BusinessCalendarProposeFormProps {
  /** What the caller may propose: the whole institution (tenant-wide only) and its branches. */
  scope: ProposalScope;
  /** The institution's business date, `dd-MM-yyyy`, or null when it could not be read. */
  businessDate: string | null;
  /** The organisation the page rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
  action?: FormAction;
}

/**
 * Proposes a closure (React Hook Form and the zod resolver, AGENTS.md). One idempotency key per
 * mount, so a retry after a failure replays. A failure names its field; success opens the record.
 */
export function BusinessCalendarProposeForm({
  scope,
  businessDate,
  contextOrganisationId,
  action = proposeClosure,
}: BusinessCalendarProposeFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const defaultScope = scope.whole ? INSTITUTION_SCOPE : (scope.branches[0]?.value ?? '');
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ClosureFormValues>({
    resolver: zodResolver(closureFormSchema),
    defaultValues: { scope: defaultScope, closureDate: '', reason: '' },
  });
  useUnsavedForm(control);
  const submitRef = useRef<HTMLButtonElement>(null);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await action(previous, formData);
      } catch (caught) {
        // The success path is a redirect(), which must keep propagating (AGENTS.md, I1).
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

  // A failed submit's field error takes focus; a failure that names no field leaves the button.
  // The closure date's refusals are the form's own message on that field.
  useEffect(() => {
    if (!failure) return;
    const errors: Partial<Record<string, string>> = {
      ...failure.fieldErrors,
      ...(DATE_REFUSALS.includes(failure.code ?? '') ? { closureDate: failure.formError } : {}),
    };
    applyFieldErrors(setError, errors, FIELDS);
    if (!FIELDS.some((name) => errors[name] !== undefined)) {
      submitRef.current?.focus();
    }
  }, [failure, setError]);

  const onValid = (values: ClosureFormValues) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    for (const name of FIELDS) formData.set(name, values[name]);
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

  const noScope = !scope.whole && scope.branches.length === 0;
  // The first day a closure may fall on: the day after the business date (the platform's rule).
  const minDate =
    businessDate === null ? undefined : (nextBusinessDateIso(businessDate) ?? undefined);

  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event) => {
        void handleSubmit(onValid)(event);
      }}
      sx={{ p: 4.5, maxWidth: 640, display: 'grid', gap: 4 }}
    >
      {failure && (
        <Alert severity="error">
          {failure.formError}
          {failure.requestId && ` Reference: ${failure.requestId}`}
        </Alert>
      )}
      {Object.keys(errors).length > 0 && (
        <Alert severity="error">
          Check the highlighted fields:{' '}
          {FIELDS.filter((name) => errors[name])
            .map((name) => FIELD_LABELS[name])
            .join(', ')}
          .
        </Alert>
      )}
      {noScope && (
        <Alert severity="info">
          You can propose a closure for a branch you can propose at, or the whole institution. You
          can propose none here.
        </Alert>
      )}
      <Controller
        name="scope"
        control={control}
        render={({ field }) => (
          <TextField
            select
            label="Scope"
            required
            value={field.value}
            onChange={(event) => {
              field.onChange(event.target.value);
            }}
            onBlur={field.onBlur}
            inputRef={field.ref}
            error={Boolean(errors.scope)}
            helperText={
              errors.scope?.message ??
              (scope.whole
                ? 'The whole institution closes its branches too.'
                : 'Only the branches you can propose a closure for.') +
                (scope.capped ? ' Only the first 500 branches are listed.' : '')
            }
          >
            {scope.whole && <MenuItem value={INSTITUTION_SCOPE}>Whole institution</MenuItem>}
            {scope.branches.map((branch) => (
              <MenuItem key={branch.value} value={branch.value}>
                {branch.label}
              </MenuItem>
            ))}
          </TextField>
        )}
      />
      <TextField
        label="Closure date"
        type="date"
        required
        {...register('closureDate')}
        error={Boolean(errors.closureDate)}
        helperText={
          errors.closureDate?.message ??
          (businessDate === null
            ? 'The day after the business date or later.'
            : `After the business date, ${formatBusinessDate(businessDate, 'short')}.`)
        }
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: minDate } }}
      />
      <TextField
        label="Reason"
        required
        multiline
        minRows={3}
        {...register('reason')}
        error={Boolean(errors.reason)}
        helperText={errors.reason?.message ?? 'Up to 500 characters.'}
      />
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button
          component={NextLink}
          href="/admin/business-calendar"
          variant="outlined"
          disabled={pending}
        >
          Cancel
        </Button>
        {!noScope && (
          <Button ref={submitRef} type="submit" variant="contained" loading={pending}>
            Propose closure
          </Button>
        )}
      </Box>
    </Box>
  );
}
