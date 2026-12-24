'use client';

import { startTransition, useActionState, useEffect, useId, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Controller, useFieldArray, useForm, useWatch, type FieldPath } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import MenuItem from '@mui/material/MenuItem';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { createFiscalYearAction } from '../fiscal-actions';
import { fiscalYearFromForm } from '../fiscal-form-schema';
import { FISCAL_YEAR_LAYOUT_KINDS, WEEK_PATTERNS } from '../../reference-data';

/** The layout fields of every kind, flat, as React Hook Form holds them (strings from inputs). */
interface PeriodRowValues {
  startDate: string;
  endDate: string;
  name: string;
}

interface YearFormValues {
  kind: string;
  code: string;
  name: string;
  startYear: string;
  startMonth: string;
  startDate: string;
  endDate: string;
  pattern: string;
  fiftyThirdWeek: boolean;
  periods: PeriodRowValues[];
}

type FormOutput = z.output<typeof fiscalYearFromForm>;

/**
 * The form's flat values reach the layout schema unchanged: an EXPLICIT row list arrives as an array
 * (no `periodsJson`), which `fiscalYearFromForm` passes through. The pass-through source carries no
 * type of its own, since the flat values and the layout union share no single input type.
 */
const yearFormResolverSchema = z.any().pipe(fiscalYearFromForm);

const FIELDS: readonly FieldPath<YearFormValues>[] = [
  'kind',
  'code',
  'name',
  'startYear',
  'startMonth',
  'startDate',
  'endDate',
  'pattern',
  'periods',
];

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const MAX_PERIODS = 53;
const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

const BLANK_ROW: PeriodRowValues = { startDate: '', endDate: '', name: '' };
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/** The ISO day after an ISO date; empty when the input is not a whole date yet. */
function dayAfter(iso: string): string {
  if (!ISO_DATE.test(iso)) return '';
  const [year = 0, month = 1, day = 1] = iso.split('-').map(Number);
  const next = new Date(Date.UTC(year, month - 1, day) + DAY_MS);
  return next.toISOString().slice(0, 10);
}

function defaultsFor(): YearFormValues {
  return {
    kind: 'CALENDAR_MONTHS',
    code: '',
    name: '',
    startYear: '',
    startMonth: '1',
    startDate: '',
    endDate: '',
    pattern: '',
    fiftyThirdWeek: false,
    periods: [],
  };
}

/**
 * The layout's wire fields for the chosen kind only (R9). A field another kind uses is not sent;
 * the EXPLICIT periods travel as one JSON string, since FormData holds no arrays.
 */
function layoutFields(values: FormOutput): Record<string, string> {
  switch (values.kind) {
    case 'CALENDAR_MONTHS':
      return { startYear: values.startYear, startMonth: values.startMonth };
    case 'WEEK_PATTERN':
      return {
        startDate: values.startDate,
        pattern: values.pattern,
        ...(values.fiftyThirdWeek ? { fiftyThirdWeek: 'on' } : {}),
      };
    case 'EXPLICIT':
      return {
        periodsJson: JSON.stringify(
          values.periods.map((row) => ({
            startDate: row.startDate,
            endDate: row.endDate,
            name: row.name ?? '',
          })),
        ),
      };
    case 'UNDIVIDED':
      return { startDate: values.startDate, endDate: values.endDate };
  }
}

interface FiscalYearFormProps {
  /** The organisation the page rendered for, so a Server Action refuses a stale submit. */
  contextOrganisationId?: string;
  /** Where Cancel goes. */
  cancelHref: string;
}

/**
 * Create a fiscal year (`fiscal_period.open`): React Hook Form with the zod resolver, one field set
 * per layout kind, and the EXPLICIT period rows in a field array. Server field errors merge back
 * with `applyFieldErrors`; the idempotency key is minted once per mount, so a retry replays.
 */
export function FiscalYearForm({ contextOrganisationId, cancelHref }: FiscalYearFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const kindErrorId = useId();
  const periodsErrorId = useId();
  const {
    control,
    register,
    handleSubmit,
    setError,
    getValues,
    formState: { errors },
  } = useForm<YearFormValues, unknown, FormOutput>({
    resolver: zodResolver(yearFormResolverSchema),
    defaultValues: defaultsFor(),
  });
  useUnsavedForm(control);
  const rows = useFieldArray({ control, name: 'periods' });
  const atMinimum = rows.fields.length <= 1;
  const atLimit = rows.fields.length >= MAX_PERIODS;
  const kind = useWatch({ control, name: 'kind' });

  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await createFiscalYearAction(previous, formData);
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

  // Applied from an effect: the field errors and the Alert commit together (as AccountForm).
  useEffect(() => {
    if (!failure) return;
    applyFieldErrors(setError, failure.fieldErrors, FIELDS);
  }, [failure, setError]);

  const onValid = (values: FormOutput) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    formData.set('kind', values.kind);
    formData.set('code', values.code);
    formData.set('name', values.name);
    for (const [name, value] of Object.entries(layoutFields(values))) formData.set(name, value);
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

  const onKindChange = (value: string, onChange: (next: string) => void) => {
    onChange(value);
    // EXPLICIT always shows at least one period row, starting blank.
    if (value === 'EXPLICIT' && getValues('periods').length === 0) {
      rows.append(BLANK_ROW);
    }
  };

  const periodsError = errors.periods?.root?.message ?? errors.periods?.message;
  // A server error on the period set names no row, so every row's dates describe it.
  const periodsDescription = periodsError ? periodsErrorId : undefined;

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
        label="Code"
        required
        {...register('code')}
        error={Boolean(errors.code)}
        helperText={errors.code?.message ?? 'Up to 32 characters, such as FY26.'}
        slotProps={{ htmlInput: { maxLength: 32, spellCheck: false } }}
      />
      <TextField
        label="Name"
        required
        {...register('name')}
        error={Boolean(errors.name)}
        helperText={errors.name?.message}
        slotProps={{ htmlInput: { maxLength: 100 } }}
      />
      <Controller
        name="kind"
        control={control}
        render={({ field }) => (
          <FormControl component="fieldset" error={Boolean(errors.kind)}>
            <FormLabel component="legend">Layout</FormLabel>
            <RadioGroup
              name={field.name}
              aria-describedby={errors.kind ? kindErrorId : undefined}
              value={field.value}
              onChange={(event) => {
                onKindChange(event.target.value, field.onChange);
              }}
            >
              {FISCAL_YEAR_LAYOUT_KINDS.map((entry) => (
                <FormControlLabel
                  key={entry.value}
                  value={entry.value}
                  control={<Radio />}
                  label={entry.label}
                />
              ))}
            </RadioGroup>
            {errors.kind && <FormHelperText id={kindErrorId}>{errors.kind.message}</FormHelperText>}
          </FormControl>
        )}
      />

      {kind === 'CALENDAR_MONTHS' && (
        <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { sm: '1fr 1fr' } }}>
          <TextField
            label="Start year"
            required
            {...register('startYear')}
            error={Boolean(errors.startYear)}
            helperText={errors.startYear?.message ?? 'From 1900 to 2200.'}
            slotProps={{ htmlInput: { inputMode: 'numeric', spellCheck: false } }}
          />
          <Controller
            name="startMonth"
            control={control}
            render={({ field }) => (
              <TextField
                select
                label="Start month"
                required
                name={field.name}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                inputRef={field.ref}
                error={Boolean(errors.startMonth)}
                helperText={errors.startMonth?.message}
              >
                {MONTHS.map((month, index) => (
                  <MenuItem key={month} value={String(index + 1)}>
                    {month}
                  </MenuItem>
                ))}
              </TextField>
            )}
          />
        </Box>
      )}

      {kind === 'WEEK_PATTERN' && (
        <Box sx={{ display: 'grid', gap: 3 }}>
          <TextField
            label="Start date"
            type="date"
            required
            {...register('startDate')}
            error={Boolean(errors.startDate)}
            helperText={errors.startDate?.message}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <Controller
            name="pattern"
            control={control}
            render={({ field }) => (
              <TextField
                select
                label="Pattern"
                required
                name={field.name}
                value={field.value}
                onChange={field.onChange}
                onBlur={field.onBlur}
                inputRef={field.ref}
                error={Boolean(errors.pattern)}
                helperText={errors.pattern?.message}
              >
                {WEEK_PATTERNS.map((entry) => (
                  <MenuItem key={entry.value} value={entry.value}>
                    {entry.label}
                  </MenuItem>
                ))}
              </TextField>
            )}
          />
          <Controller
            name="fiftyThirdWeek"
            control={control}
            render={({ field }) => (
              <FormControl>
                <FormControlLabel
                  label="Add a 53rd week"
                  control={
                    <Checkbox
                      name={field.name}
                      checked={field.value}
                      onChange={(event) => {
                        field.onChange(event.target.checked);
                      }}
                    />
                  }
                />
              </FormControl>
            )}
          />
        </Box>
      )}

      {kind === 'EXPLICIT' && (
        <Box sx={{ display: 'grid', gap: 3 }}>
          {rows.fields.map((row, index) => {
            const rowErrors = errors.periods?.[index];
            return (
              <Box
                key={row.id}
                component="fieldset"
                sx={{ border: 0, m: 0, p: 0, display: 'grid', gap: 2, minWidth: 0 }}
              >
                <Typography component="legend" variant="subtitle2" sx={{ mb: 1 }}>
                  Period {index + 1}
                </Typography>
                <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { sm: '1fr 1fr' } }}>
                  <TextField
                    label="Starts"
                    type="date"
                    required
                    {...register(`periods.${index}.startDate`)}
                    error={Boolean(rowErrors?.startDate)}
                    helperText={rowErrors?.startDate?.message}
                    slotProps={{
                      inputLabel: { shrink: true },
                      htmlInput: { 'aria-describedby': periodsDescription },
                    }}
                  />
                  <TextField
                    label="Ends"
                    type="date"
                    required
                    {...register(`periods.${index}.endDate`)}
                    error={Boolean(rowErrors?.endDate)}
                    helperText={rowErrors?.endDate?.message}
                    slotProps={{
                      inputLabel: { shrink: true },
                      htmlInput: { 'aria-describedby': periodsDescription },
                    }}
                  />
                </Box>
                <TextField
                  label="Name (optional)"
                  {...register(`periods.${index}.name`)}
                  error={Boolean(rowErrors?.name)}
                  helperText={rowErrors?.name?.message}
                  slotProps={{ htmlInput: { maxLength: 100 } }}
                />
                <Box>
                  <Button
                    variant="text"
                    color="error"
                    disabled={atMinimum}
                    onClick={() => {
                      rows.remove(index);
                    }}
                    aria-label={`Remove period ${index + 1}`}
                  >
                    Remove
                  </Button>
                </Box>
              </Box>
            );
          })}
          {periodsError && (
            <Alert id={periodsErrorId} severity="error" role="alert">
              {periodsError}
            </Alert>
          )}
          <Box>
            <Button
              variant="outlined"
              disabled={atLimit}
              onClick={() => {
                const previousEnd = getValues(`periods.${rows.fields.length - 1}.endDate`);
                rows.append({ ...BLANK_ROW, startDate: dayAfter(previousEnd) });
              }}
            >
              Add period
            </Button>
          </Box>
        </Box>
      )}

      {kind === 'UNDIVIDED' && (
        <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { sm: '1fr 1fr' } }}>
          <TextField
            label="Start date"
            type="date"
            required
            {...register('startDate')}
            error={Boolean(errors.startDate)}
            helperText={errors.startDate?.message}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            label="End date"
            type="date"
            required
            {...register('endDate')}
            error={Boolean(errors.endDate)}
            helperText={errors.endDate?.message}
            slotProps={{ inputLabel: { shrink: true } }}
          />
        </Box>
      )}

      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={cancelHref} variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" loading={pending}>
          Create fiscal year
        </Button>
      </Box>
    </Box>
  );
}
