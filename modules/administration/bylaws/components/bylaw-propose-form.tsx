'use client';

import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormGroup from '@mui/material/FormGroup';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import TextField from '@mui/material/TextField';
import { Controller, useForm } from 'react-hook-form';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult, FormAction } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { proposeBylaws } from '../bylaw-actions';
import { MEMBER_TYPES, type BylawParameters } from '../bylaw-contract';
import {
  bylawFormDefaults,
  bylawFormSchema,
  MAX_DORMANCY_MONTHS,
  MAX_NOTICE_DAYS,
  type BylawFormValues,
} from '../bylaw-form-rules';
import { MEMBER_TYPE_LABELS } from '../bylaw-rules';

const FIELD_LABELS = {
  effectiveFrom: 'In force from',
  entranceFee: 'Entrance fee',
  exitNoticeDays: 'Exit notice',
  dormancyMonths: 'Dormancy',
  allowedMemberTypes: 'Member types',
} as const satisfies Record<keyof BylawFormValues, string>;

const FIELDS = [
  'effectiveFrom',
  'entranceFee',
  'exitNoticeDays',
  'dormancyMonths',
  'allowedMemberTypes',
] as const;

const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

export interface BylawProposeFormProps {
  /** The institution's functional currency: shown, never typed (the platform checks it). */
  currencyCode: string;
  /** The approved version's values, which the form opens on; `null` for a first version. */
  current: BylawParameters | null;
  /** The approved version's start, as read: the new one starts after it. */
  startsAfter: string | null;
  /** The organisation the page rendered for: sent so a stale submit is refused. */
  contextOrganisationId?: string;
  action?: FormAction;
}

/**
 * Proposes a whole by-law version. One idempotency key per mount, so a retry after a failure
 * replays. A success opens the new version's record.
 */
export function BylawProposeForm({
  currencyCode,
  current,
  startsAfter,
  contextOrganisationId,
  action = proposeBylaws,
}: BylawProposeFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<BylawFormValues>({
    resolver: zodResolver(bylawFormSchema(currencyCode)),
    defaultValues: bylawFormDefaults(current),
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
  useEffect(() => {
    if (!failure) return;
    applyFieldErrors(setError, failure.fieldErrors, FIELDS);
    if (!FIELDS.some((name) => failure.fieldErrors[name] !== undefined)) {
      submitRef.current?.focus();
    }
  }, [failure, setError]);

  const onValid = (values: BylawFormValues) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    formData.set('currencyCode', currencyCode);
    for (const name of FIELDS) formData.set(name, String(values[name]));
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
      {Object.keys(errors).length > 0 && (
        <Alert severity="error">
          Check the highlighted fields:{' '}
          {FIELDS.filter((name) => errors[name])
            .map((name) => FIELD_LABELS[name])
            .join(', ')}
          .
        </Alert>
      )}
      <TextField
        label={FIELD_LABELS.effectiveFrom}
        type="date"
        required
        {...register('effectiveFrom')}
        error={Boolean(errors.effectiveFrom)}
        helperText={
          errors.effectiveFrom?.message ??
          `From the business date to one year after it${startsAfter ? `, and after ${startsAfter}, when the approved version started` : ''}.`
        }
        slotProps={{ inputLabel: { shrink: true } }}
      />
      <TextField
        label={`${FIELD_LABELS.entranceFee} (${currencyCode})`}
        required
        {...register('entranceFee')}
        error={Boolean(errors.entranceFee)}
        helperText={errors.entranceFee?.message ?? 'What a person pays to join. Enter 0 for none.'}
        slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' } }}
      />
      <TextField
        label={`${FIELD_LABELS.exitNoticeDays} (days)`}
        required
        {...register('exitNoticeDays')}
        error={Boolean(errors.exitNoticeDays)}
        helperText={
          errors.exitNoticeDays?.message ??
          `The notice a member gives before leaving, from 0 to ${MAX_NOTICE_DAYS} days.`
        }
        slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'off' } }}
      />
      <TextField
        label={`${FIELD_LABELS.dormancyMonths} (months)`}
        required
        {...register('dormancyMonths')}
        error={Boolean(errors.dormancyMonths)}
        helperText={
          errors.dormancyMonths?.message ??
          `The time without activity before a member is dormant, from 1 to ${MAX_DORMANCY_MONTHS} months.`
        }
        slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'off' } }}
      />
      <Controller
        name="allowedMemberTypes"
        control={control}
        render={({ field }) => (
          <FormControl
            component="fieldset"
            error={Boolean(errors.allowedMemberTypes)}
            aria-describedby="bylaw-member-types-help"
          >
            <FormLabel component="legend" required>
              {FIELD_LABELS.allowedMemberTypes}
            </FormLabel>
            <FormGroup>
              {MEMBER_TYPES.map((type, index) => (
                <FormControlLabel
                  key={type}
                  label={MEMBER_TYPE_LABELS[type]}
                  control={
                    <Checkbox
                      checked={field.value.includes(type)}
                      onBlur={field.onBlur}
                      slotProps={{ input: { ref: index === 0 ? field.ref : undefined } }}
                      onChange={(_event, checked) => {
                        // Kept in the platform's order, whatever order they were ticked in.
                        field.onChange(
                          MEMBER_TYPES.filter((other) =>
                            other === type ? checked : field.value.includes(other),
                          ),
                        );
                      }}
                    />
                  }
                />
              ))}
            </FormGroup>
            <FormHelperText id="bylaw-member-types-help">
              {errors.allowedMemberTypes?.message ?? 'Who the by-laws let join.'}
            </FormHelperText>
          </FormControl>
        )}
      />
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href="/admin/bylaws" variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button ref={submitRef} type="submit" variant="contained" loading={pending}>
          Propose by-laws
        </Button>
      </Box>
    </Box>
  );
}
