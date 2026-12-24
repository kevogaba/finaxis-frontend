'use client';

import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult, FormAction } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { amendPackVersion, proposePackVersion } from '../pack-version-actions';
import {
  applyTypeChoice,
  blankRow,
  isReadOnlyRow,
  PARAMETERS_MAX,
  proposeFormSchema,
  type ParameterRow,
  type ProposeFormValues,
  SUMMARY_MAX,
  TYPE_CHOICE_LABELS,
  TYPE_CHOICES,
  type TypeChoice,
  typeChoiceOf,
  wireParameters,
} from '../pack-form-rules';

/** The fields the server can name a failure on (the form's own). */
const FIELDS = ['effectiveFrom', 'changeSummary'] as const;

const FIELD_LABELS: Record<(typeof FIELDS)[number], string> = {
  effectiveFrom: 'Takes effect on',
  changeSummary: 'Change summary',
};

/** Mirrors the other forms' catch: never `caught.message` (AGENTS.md, the I1 defect class). */
const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

const VALUE_HINTS: Record<TypeChoice, string> = {
  BOOLEAN: 'Yes or no.',
  INTEGER: 'A whole number, up to 15 digits.',
  DECIMAL: 'A decimal number, such as 12.5.',
  PERCENT: 'A percentage, such as 15.',
  MONEY: 'An amount, such as 2000000, in the currency to its right.',
  MONTH_DAY: 'A day and month as dd-MM, such as 01-07.',
  LANGUAGE: 'A two-letter code in lower case, such as en.',
  LANGUAGE_LIST: 'Two-letter codes in lower case, separated by commas.',
  CURRENCY: 'A three-letter code, such as KES.',
  TIMEZONE: 'An IANA time zone, such as Africa/Nairobi.',
  ENUM: 'One member of the set.',
  ENUM_LIST: 'Members of the set, separated by commas. Leave it empty for none.',
};

const UNKNOWN_TYPE_HINT =
  'A type this form does not know. It is kept as stored and cannot be changed here.';
const UNKNOWN_VALUE_HINT = 'Shown as stored. This form cannot change it.';

export interface PackVersionFormProps {
  mode: 'propose' | 'amend';
  packId: string;
  /** The version being amended (amend only). */
  versionId?: string;
  /** The start date (ISO) and summary the form opens on; fixed in amend mode. */
  effectiveFrom: string;
  changeSummary: string;
  /** The rows to open on: a prefilled set, or one blank row. */
  rows: readonly ParameterRow[];
  /** Read-only facts shown in amend mode (the start date as read, the summary). */
  factsNote?: string;
  cancelHref: string;
  /** The organisation the page rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
  action?: FormAction;
}

/**
 * Proposes a pack version, or amends a draft's parameters (React Hook Form and the zod resolver). One
 * idempotency key per mount: a retry after a failure replays. A refusal shows one alert, with its
 * request reference; a refusal that names a field also marks that field. Removing a row moves focus to
 * the row that takes its place, or to Add parameter when none does.
 */
export function PackVersionForm({
  mode,
  packId,
  versionId,
  effectiveFrom,
  changeSummary,
  rows,
  factsNote,
  cancelHref,
  contextOrganisationId,
  action,
}: PackVersionFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const defaultAction = mode === 'propose' ? proposePackVersion : amendPackVersion;
  const {
    control,
    register,
    handleSubmit,
    setError,
    setValue,
    formState: { errors },
  } = useForm<ProposeFormValues>({
    resolver: zodResolver(proposeFormSchema),
    defaultValues: {
      effectiveFrom,
      changeSummary,
      parameters: rows.length > 0 ? [...rows] : [blankRow()],
    },
  });
  useUnsavedForm(control);
  const { fields, append, remove } = useFieldArray({ control, name: 'parameters' });
  // The rows as the user has them now: the field array's own copies keep the values the row opened on.
  const current = useWatch({ control, name: 'parameters' });
  const submitRef = useRef<HTMLButtonElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  // Where focus goes once a removal has rendered: a row's key field, or Add parameter.
  const focusAfterRemove = useRef<number | 'add' | null>(null);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await (action ?? defaultAction)(previous, formData);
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
  useEffect(() => {
    if (!failure) return;
    applyFieldErrors(setError, failure.fieldErrors, FIELDS);
    if (!FIELDS.some((name) => failure.fieldErrors[name] !== undefined)) {
      submitRef.current?.focus();
    }
  }, [failure, setError]);

  const parameterCount = fields.length;
  const atLimit = parameterCount >= PARAMETERS_MAX;
  const atMinimum = parameterCount <= 1;

  useEffect(() => {
    const target = focusAfterRemove.current;
    if (target === null) return;
    focusAfterRemove.current = null;
    if (target === 'add') {
      addRef.current?.focus();
    } else {
      document.getElementById(`pack-parameter-${target}-key`)?.focus();
    }
  }, [parameterCount]);

  const onValid = (values: ProposeFormValues) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    formData.set('packId', packId);
    if (versionId) formData.set('versionId', versionId);
    if (mode === 'propose') {
      formData.set('effectiveFrom', values.effectiveFrom);
      formData.set('changeSummary', values.changeSummary);
    }
    formData.set('parameters', JSON.stringify(wireParameters(values.parameters)));
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

  const formErrors = Object.keys(errors).length > 0;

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
      {formErrors && !failure && (
        <Alert severity="error">Check the highlighted fields before saving.</Alert>
      )}
      {mode === 'amend' && factsNote && (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {factsNote}
        </Typography>
      )}

      {mode === 'propose' ? (
        <Box sx={{ display: 'grid', gap: 3, maxWidth: 640 }}>
          <TextField
            label={FIELD_LABELS.effectiveFrom}
            type="date"
            required
            {...register('effectiveFrom')}
            error={Boolean(errors.effectiveFrom)}
            helperText={
              errors.effectiveFrom?.message ??
              'The first day the version is in force. It must fall after today.'
            }
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            label={FIELD_LABELS.changeSummary}
            required
            multiline
            minRows={2}
            {...register('changeSummary')}
            error={Boolean(errors.changeSummary)}
            helperText={
              errors.changeSummary?.message ??
              `What this version changes. Up to ${SUMMARY_MAX} characters.`
            }
          />
        </Box>
      ) : null}

      <Box
        component="section"
        aria-labelledby="pack-version-parameters"
        sx={{ display: 'grid', gap: 3 }}
      >
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 2,
          }}
        >
          <Typography id="pack-version-parameters" variant="h3" component="h2">
            Parameters
          </Typography>
          <Button
            ref={addRef}
            variant="outlined"
            size="small"
            disabled={atLimit}
            onClick={() => {
              append(blankRow());
            }}
          >
            Add parameter
          </Button>
        </Box>
        {atLimit && (
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            A version holds at most {PARAMETERS_MAX} parameters.
          </Typography>
        )}

        {fields.map((field, index) => {
          const number = index + 1;
          const row = current[index] ?? field;
          const readOnly = isReadOnlyRow(row);
          const choice = typeChoiceOf(row);
          const rowErrors = errors.parameters?.[index];
          return (
            <Box
              key={field.id}
              sx={{
                display: 'grid',
                gap: 2,
                gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) auto' },
                alignItems: 'start',
              }}
            >
              <Box
                sx={{
                  display: 'grid',
                  gap: 2,
                  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
                }}
              >
                <TextField
                  id={`pack-parameter-${index}-key`}
                  label={`Key, parameter ${number}`}
                  required
                  {...register(`parameters.${index}.key`)}
                  error={Boolean(rowErrors?.key)}
                  helperText={rowErrors?.key?.message}
                  slotProps={{ htmlInput: { autoComplete: 'off' } }}
                />
                {readOnly ? (
                  <TextField
                    label={`Value type, parameter ${number}`}
                    value={row.valueType}
                    disabled
                    helperText={UNKNOWN_TYPE_HINT}
                  />
                ) : (
                  <TextField
                    select
                    label={`Value type, parameter ${number}`}
                    value={choice}
                    onChange={(event) => {
                      const next = applyTypeChoice(row, event.target.value as TypeChoice);
                      setValue(`parameters.${index}.valueType`, next.valueType, {
                        shouldDirty: true,
                      });
                      setValue(`parameters.${index}.enumList`, next.enumList, {
                        shouldDirty: true,
                      });
                      setValue(`parameters.${index}.valueText`, next.valueText, {
                        shouldDirty: true,
                      });
                    }}
                  >
                    {TYPE_CHOICES.map((type) => (
                      <MenuItem key={type} value={type}>
                        {TYPE_CHOICE_LABELS[type]}
                      </MenuItem>
                    ))}
                  </TextField>
                )}
                <Box
                  sx={{
                    display: 'grid',
                    gap: 2,
                    gridTemplateColumns:
                      !readOnly && row.valueType === 'MONEY'
                        ? 'minmax(0, 1fr) minmax(0, 11rem)'
                        : '1fr',
                  }}
                >
                  {!readOnly && row.valueType === 'BOOLEAN' ? (
                    <TextField
                      select
                      label={`Value, parameter ${number}`}
                      required
                      value={row.valueText}
                      onChange={(event) => {
                        setValue(`parameters.${index}.valueText`, event.target.value, {
                          shouldDirty: true,
                        });
                      }}
                      error={Boolean(rowErrors?.valueText)}
                      helperText={rowErrors?.valueText?.message ?? VALUE_HINTS.BOOLEAN}
                    >
                      <MenuItem value="true">Yes</MenuItem>
                      <MenuItem value="false">No</MenuItem>
                    </TextField>
                  ) : (
                    <TextField
                      label={`Value, parameter ${number}`}
                      required={!readOnly}
                      {...(readOnly
                        ? {
                            value: row.valueText,
                            slotProps: { htmlInput: { readOnly: true } },
                          }
                        : {
                            ...register(`parameters.${index}.valueText`),
                            slotProps: { htmlInput: { autoComplete: 'off' } },
                          })}
                      error={Boolean(rowErrors?.valueText)}
                      helperText={
                        rowErrors?.valueText?.message ??
                        (readOnly ? UNKNOWN_VALUE_HINT : VALUE_HINTS[choice])
                      }
                    />
                  )}
                  {!readOnly && row.valueType === 'MONEY' && (
                    <TextField
                      label={`Currency, parameter ${number}`}
                      required
                      {...register(`parameters.${index}.currency`)}
                      error={Boolean(rowErrors?.currency)}
                      helperText={rowErrors?.currency?.message}
                      slotProps={{ htmlInput: { autoComplete: 'off' } }}
                    />
                  )}
                </Box>
                <TextField
                  label={`Source citation, parameter ${number}`}
                  required
                  {...register(`parameters.${index}.sourceCitation`)}
                  error={Boolean(rowErrors?.sourceCitation)}
                  helperText={rowErrors?.sourceCitation?.message}
                />
              </Box>
              <Button
                variant="outlined"
                color="error"
                size="small"
                aria-label={`Remove parameter ${number}`}
                disabled={atMinimum}
                onClick={() => {
                  focusAfterRemove.current = index < parameterCount - 1 ? index : 'add';
                  remove(index);
                }}
              >
                Remove
              </Button>
            </Box>
          );
        })}
      </Box>

      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={cancelHref} variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button ref={submitRef} type="submit" variant="contained" loading={pending}>
          {mode === 'propose' ? 'Propose version' : 'Save changes'}
        </Button>
      </Box>
    </Box>
  );
}
