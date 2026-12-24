'use client';

import { startTransition, useActionState, useEffect, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { addFiscalPeriodAction } from '../fiscal-actions';
import { addPeriodFormSchema } from '../fiscal-form-schema';

type FormInput = z.input<typeof addPeriodFormSchema>;
type FormOutput = z.output<typeof addPeriodFormSchema>;

const FIELDS: readonly (keyof FormInput)[] = ['name', 'startDate', 'endDate'];

const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

interface AddPeriodFormProps {
  yearId: string;
  /** The next slot's start (ISO), pre-filled: the day after the last period ends, or the year's start. */
  defaultStartDate: string;
  /** The organisation the page rendered for, so a Server Action refuses a stale submit. */
  contextOrganisationId?: string;
  cancelHref: string;
}

/**
 * Append the next period of a year (`fiscal_period.open`). React Hook Form with the zod resolver;
 * the start is pre-filled with the next slot, and one idempotency key per mount means a retry
 * replays. Success redirects to the year record.
 */
export function AddPeriodForm({
  yearId,
  defaultStartDate,
  contextOrganisationId,
  cancelHref,
}: AddPeriodFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormInput, unknown, FormOutput>({
    resolver: zodResolver(addPeriodFormSchema),
    defaultValues: { name: '', startDate: defaultStartDate, endDate: '' },
  });
  useUnsavedForm(control);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await addFiscalPeriodAction(yearId, previous, formData);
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

  useEffect(() => {
    if (!failure) return;
    applyFieldErrors(setError, failure.fieldErrors, FIELDS);
  }, [failure, setError]);

  const onValid = (values: FormOutput) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    formData.set('name', values.name);
    formData.set('startDate', values.startDate);
    formData.set('endDate', values.endDate);
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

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
      <TextField
        label="Name"
        required
        {...register('name')}
        error={Boolean(errors.name)}
        helperText={errors.name?.message ?? 'Up to 100 characters, such as March 2026.'}
        slotProps={{ htmlInput: { maxLength: 100 } }}
      />
      <TextField
        label="Starts"
        type="date"
        required
        {...register('startDate')}
        error={Boolean(errors.startDate)}
        helperText={errors.startDate?.message}
        slotProps={{ inputLabel: { shrink: true } }}
      />
      <TextField
        label="Ends"
        type="date"
        required
        {...register('endDate')}
        error={Boolean(errors.endDate)}
        helperText={errors.endDate?.message ?? 'At most 366 days, and inside the fiscal year.'}
        slotProps={{ inputLabel: { shrink: true } }}
      />
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={cancelHref} variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" loading={pending}>
          Add period
        </Button>
      </Box>
    </Box>
  );
}
