'use client';

import { startTransition, useActionState, useEffect, useMemo, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Controller, useForm, useWatch } from 'react-hook-form';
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
import { basisPointsAsPercent } from '@/lib/accounting/money';
import type { ActionResult } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { proposeToleranceAction } from '../tolerance-actions';
import { proposeToleranceSchemaFor, type ProposeToleranceValues } from '../tolerance-form-schema';

const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

interface ProposeToleranceFormProps {
  /** Null when the caller can't read it; the platform then refuses it. */
  functionalCurrency: string | null;
  /** A replacement's currency; null starts on the default tolerance. */
  initialCurrency: string | null;
  contextOrganisationId?: string;
  cancelHref: string;
}

/** Propose the default tolerance or one currency's own. */
export function ProposeToleranceForm({
  functionalCurrency,
  initialCurrency,
  contextOrganisationId,
  cancelHref,
}: ProposeToleranceFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const schema = useMemo(() => proposeToleranceSchemaFor(functionalCurrency), [functionalCurrency]);
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ProposeToleranceValues, unknown, ProposeToleranceValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      scope: initialCurrency === null ? 'default' : 'currency',
      currencyCode: initialCurrency ?? '',
      bandBps: '',
      maxRateAgeDays: '0',
    },
  });
  useUnsavedForm(control);
  const [scope, bandBps] = useWatch({ control, name: ['scope', 'bandBps'] });
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await proposeToleranceAction(previous, formData);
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
    applyFieldErrors(setError, failure.fieldErrors, ['currencyCode', 'bandBps', 'maxRateAgeDays']);
  }, [failure, setError]);

  const onValid = (values: ProposeToleranceValues) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    Object.entries(values).forEach(([name, value]) => {
      formData.set(name, value);
    });
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

  const typedBand = bandBps.trim();
  const bandHelp = /^\d{1,5}$/.test(typedBand)
    ? `That is ${basisPointsAsPercent(typedBand)}% above or below the approved rate.`
    : '100 basis points is 1%.';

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
        name="scope"
        control={control}
        render={({ field }) => (
          <FormControl component="fieldset">
            <FormLabel component="legend">Applies to</FormLabel>
            <RadioGroup name={field.name} value={field.value} onChange={field.onChange}>
              <FormControlLabel
                value="default"
                control={<Radio />}
                label="Every foreign currency (the default)"
              />
              <FormControlLabel value="currency" control={<Radio />} label="One currency" />
            </RadioGroup>
          </FormControl>
        )}
      />
      {scope === 'currency' && (
        <TextField
          label="Currency"
          required
          {...register('currencyCode')}
          error={Boolean(errors.currencyCode)}
          helperText={
            errors.currencyCode?.message ??
            'Three letters, such as USD. It is used instead of the default for this currency.'
          }
          slotProps={{
            htmlInput: {
              maxLength: 3,
              autoComplete: 'off',
              style: { textTransform: 'uppercase' },
            },
          }}
        />
      )}
      <TextField
        label="Band in basis points"
        required
        {...register('bandBps')}
        error={Boolean(errors.bandBps)}
        helperText={errors.bandBps?.message ?? bandHelp}
        slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'off', maxLength: 5 } }}
      />
      <TextField
        label="Oldest approved rate, in days"
        required
        {...register('maxRateAgeDays')}
        error={Boolean(errors.maxRateAgeDays)}
        helperText={
          errors.maxRateAgeDays?.message ??
          "0 means the rate must be for the journal's own posting date. Use 3 to cover a weekend."
        }
        slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'off', maxLength: 2 } }}
      />
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={cancelHref} variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" loading={pending}>
          Propose tolerance
        </Button>
      </Box>
    </Box>
  );
}
