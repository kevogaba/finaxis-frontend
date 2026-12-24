'use client';

import { startTransition, useActionState, useEffect, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import TextField from '@mui/material/TextField';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { BALANCE_WATCH_KINDS } from '../../reference-data';
import { proposeThresholdAction } from '../threshold-actions';
import { proposeThresholdSchema, type ProposeThresholdValues } from '../threshold-form-schema';

const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

interface ProposeThresholdFormProps {
  /** Null when the caller can't read it. */
  functionalCurrency: string | null;
  /** A replacement's kind; the first kind otherwise. */
  initialKind: string | null;
  contextOrganisationId?: string;
  cancelHref: string;
}

/** Propose the balance above which watched accounts of one kind are over the limit. */
export function ProposeThresholdForm({
  functionalCurrency,
  initialKind,
  contextOrganisationId,
  cancelHref,
}: ProposeThresholdFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ProposeThresholdValues>({
    resolver: zodResolver(proposeThresholdSchema),
    defaultValues: { watchKind: initialKind ?? 'SUSPENSE', amount: '' },
  });
  useUnsavedForm(control);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await proposeThresholdAction(previous, formData);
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
    applyFieldErrors(setError, failure.fieldErrors, ['amount']);
  }, [failure, setError]);

  const onValid = (values: ProposeThresholdValues) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    formData.set('watchKind', values.watchKind);
    formData.set('amount', values.amount);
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
      sx={{ p: 4.5, display: 'grid', gap: 4, maxWidth: 730 }}
    >
      {failure && (
        <Alert severity="error">
          {failure.formError}
          {failure.requestId && ` Reference: ${failure.requestId}`}
        </Alert>
      )}
      <Controller
        name="watchKind"
        control={control}
        render={({ field }) => (
          <FormControl component="fieldset">
            <FormLabel component="legend">Applies to accounts watched as</FormLabel>
            <RadioGroup name={field.name} value={field.value} onChange={field.onChange}>
              {BALANCE_WATCH_KINDS.map((kind) => (
                <FormControlLabel
                  key={kind.value}
                  value={kind.value}
                  control={<Radio />}
                  label={kind.label}
                />
              ))}
            </RadioGroup>
          </FormControl>
        )}
      />
      <TextField
        label={functionalCurrency === null ? 'Amount' : `Amount in ${functionalCurrency}`}
        required
        {...register('amount')}
        error={Boolean(errors.amount)}
        helperText={
          errors.amount?.message ??
          `An account is over when its balance across all branches is more than this, debit or credit.${functionalCurrency === null ? ' Use your functional currency.' : ''}`
        }
        slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off', maxLength: 24 } }}
      />
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={cancelHref} variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" loading={pending}>
          Propose threshold
        </Button>
      </Box>
    </Box>
  );
}
