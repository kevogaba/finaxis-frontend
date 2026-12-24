'use client';

import { startTransition, useActionState, useEffect, useMemo, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import AddOutlined from '@mui/icons-material/AddOutlined';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { EXCHANGE_RATE_TYPES } from '../../reference-data';
import { proposeRatesAction } from '../rate-actions';
import {
  blankRow,
  isAfter,
  MAX_RATES,
  proposeRatesSchemaFor,
  type ProposeRatesValues,
  type RateRowValues,
} from '../rate-form-schema';

const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

interface ProposeRatesFormProps {
  /** Null when the caller can't read it: the form then says "your functional currency". */
  functionalCurrency: string | null;
  /** The day a later date is warned about (ISO): the business date, or today when that is unread. */
  today: string;
  /** Whether `today` is the business date, for the warning's words. */
  todayIsBusinessDate: boolean;
  /** A correction's currency, type and date. */
  initial?: Partial<RateRowValues>;
  contextOrganisationId?: string;
  cancelHref: string;
}

/**
 * Propose 1 to 100 rates together. The platform takes all of them or none and doesn't say which one
 * it refused, so every fault that can be found here is shown on its own row first.
 */
export function ProposeRatesForm({
  functionalCurrency,
  today,
  todayIsBusinessDate,
  initial,
  contextOrganisationId,
  cancelHref,
}: ProposeRatesFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const schema = useMemo(() => proposeRatesSchemaFor(functionalCurrency), [functionalCurrency]);
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<ProposeRatesValues, unknown, ProposeRatesValues>({
    resolver: zodResolver(schema),
    defaultValues: { rates: [{ ...blankRow(), ...initial }] },
  });
  useUnsavedForm(control);
  const { fields, append, remove } = useFieldArray({ control, name: 'rates' });
  const rows = useWatch({ control, name: 'rates' });
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await proposeRatesAction(previous, formData);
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
    applyFieldErrors(
      setError,
      failure.fieldErrors,
      Array.from({ length: MAX_RATES }, (_, index) =>
        (['currencyCode', 'rateType', 'rateDate', 'rate'] as const).map(
          (name) => `rates.${index}.${name}` as const,
        ),
      ).flat(),
    );
  }, [failure, setError]);

  const onValid = (values: ProposeRatesValues) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    formData.set('ratesJson', JSON.stringify(values.rates));
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

  const functional = functionalCurrency ?? 'of your functional currency';
  const atLimit = fields.length >= MAX_RATES;
  const futureWarning = todayIsBusinessDate
    ? "This is after today's business date. Check the date before you propose it."
    : 'This date is in the future. Check it before you propose it.';

  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event) => {
        void handleSubmit(onValid)(event);
      }}
      sx={{ p: 4.5, display: 'grid', gap: 4 }}
    >
      {failure && (
        <Alert severity="error">
          {failure.formError}
          {failure.requestId && ` Reference: ${failure.requestId}`}
        </Alert>
      )}
      <Typography variant="body2" sx={{ color: 'text.secondary', maxWidth: 730 }}>
        Each rate says how much {functional} one unit of the currency is worth. All the rates here
        are proposed together, or none are.
      </Typography>
      <Box role="group" aria-label="Rates" sx={{ display: 'grid', gap: 4 }}>
        {fields.map((field, index) => {
          const number = index + 1;
          const row = rows[index];
          const rowErrors = errors.rates?.[index];
          const code = (row?.currencyCode ?? '').trim().toUpperCase();
          const unit = /^[A-Z]{3}$/.test(code) ? code : 'unit of the currency';
          const isFuture = isAfter(row?.rateDate ?? '', today);
          return (
            <Box
              key={field.id}
              role="group"
              aria-label={`Rate ${number}`}
              sx={{
                display: 'grid',
                gap: 3,
                p: 4,
                border: 1,
                borderColor: 'divider',
                borderRadius: 2,
              }}
            >
              <Box
                sx={{
                  display: 'grid',
                  gap: 3,
                  alignItems: 'start',
                  gridTemplateColumns: {
                    xs: 'minmax(0, 1fr)',
                    sm: 'repeat(2, minmax(0, 1fr))',
                    lg: 'repeat(4, minmax(0, 1fr))',
                  },
                }}
              >
                <TextField
                  label={`Currency ${number}`}
                  required
                  {...register(`rates.${index}.currencyCode`)}
                  error={Boolean(rowErrors?.currencyCode)}
                  helperText={rowErrors?.currencyCode?.message ?? 'Three letters, such as USD.'}
                  slotProps={{
                    htmlInput: {
                      maxLength: 3,
                      autoComplete: 'off',
                      style: { textTransform: 'uppercase' },
                    },
                  }}
                />
                <Controller
                  name={`rates.${index}.rateType`}
                  control={control}
                  render={({ field: type, fieldState }) => (
                    <TextField
                      select
                      label={`Type ${number}`}
                      required
                      value={type.value}
                      onChange={type.onChange}
                      onBlur={type.onBlur}
                      inputRef={type.ref}
                      error={Boolean(fieldState.error)}
                      helperText={
                        fieldState.error?.message ??
                        (type.value === 'CLOSING'
                          ? 'Used to revalue balances at a period end.'
                          : 'Used to check the rates on journals.')
                      }
                    >
                      {EXCHANGE_RATE_TYPES.map((option) => (
                        <MenuItem key={option.value} value={option.value}>
                          {option.label}
                        </MenuItem>
                      ))}
                    </TextField>
                  )}
                />
                <TextField
                  label={`Date ${number}`}
                  type="date"
                  required
                  {...register(`rates.${index}.rateDate`)}
                  error={Boolean(rowErrors?.rateDate)}
                  helperText={rowErrors?.rateDate?.message ?? 'The day the rate is for.'}
                  slotProps={{ inputLabel: { shrink: true } }}
                />
                <TextField
                  label={`Rate ${number}`}
                  required
                  {...register(`rates.${index}.rate`)}
                  error={Boolean(rowErrors?.rate)}
                  helperText={
                    rowErrors?.rate?.message ??
                    `${functionalCurrency ?? 'Functional currency'} per 1 ${unit}.`
                  }
                  slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' } }}
                />
              </Box>
              <Box
                sx={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 2,
                }}
              >
                {/* The live region stays mounted, so the warning is announced when it appears. */}
                <Box role="status">
                  {isFuture && (
                    <Alert severity="warning" role="note">
                      {futureWarning}
                    </Alert>
                  )}
                </Box>
                {fields.length > 1 && (
                  <Button
                    size="small"
                    color="error"
                    startIcon={<DeleteOutlined />}
                    aria-label={`Remove rate ${number}`}
                    disabled={pending}
                    onClick={() => {
                      remove(index);
                    }}
                  >
                    Remove
                  </Button>
                )}
              </Box>
            </Box>
          );
        })}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}>
        <Button
          variant="outlined"
          startIcon={<AddOutlined />}
          disabled={atLimit || pending}
          onClick={() => {
            append(blankRow(rows.at(-1)), { focusName: `rates.${fields.length}.currencyCode` });
          }}
        >
          Add another rate
        </Button>
        {atLimit && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            You can propose at most {MAX_RATES} rates at once.
          </Typography>
        )}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={cancelHref} variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" loading={pending}>
          {fields.length === 1 ? 'Propose rate' : `Propose ${fields.length} rates`}
        </Button>
      </Box>
    </Box>
  );
}
