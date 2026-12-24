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
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult, FormAction } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { requestRegulatoryBinding } from '../binding-actions';
import { requestFormSchema, type RequestFormValues } from '../binding-form-rules';

/** The fields the server can name a failure on. */
const FIELDS = ['packCode', 'effectiveFrom'] as const;

/** Mirrors the other forms' catch: never the caught message (AGENTS.md, I1). */
const SUBMIT_FAILED =
  "We couldn't confirm this request. Try again; it's safe to retry. If it keeps failing, reload the page.";

export interface PackChoice {
  value: string;
  label: string;
}

export interface BindingRequestFormProps {
  tenantId: string;
  packs: readonly PackChoice[];
  /** Said under the Pack field when the country holds more packs than one page shows. */
  packsNote: string | null;
  /** Whether the institution is already bound: a change takes a start date, an initial one none. */
  bound: boolean;
  /** The organisation the page rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
  cancelHref: string;
  action?: FormAction;
}

/**
 * Requests a regulatory binding for the institution (React Hook Form and the zod resolver). One key
 * per mount: a retry after a failure replays. A named refusal returns to its field.
 */
export function BindingRequestForm({
  tenantId,
  packs,
  packsNote,
  bound,
  contextOrganisationId,
  cancelHref,
  action = requestRegulatoryBinding,
}: BindingRequestFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<RequestFormValues>({
    resolver: zodResolver(requestFormSchema(bound)),
    defaultValues: { packCode: '', effectiveFrom: '' },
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
  // A refusal that names a field shows its message on that field alone: one message, not three.
  const namedFailure = failure !== null && Object.keys(failure.fieldErrors).length > 0;

  // A failed submit's field error takes focus; a failure that names no field leaves the button.
  useEffect(() => {
    if (!failure) return;
    applyFieldErrors(setError, failure.fieldErrors, FIELDS);
    if (!FIELDS.some((name) => failure.fieldErrors[name] !== undefined)) {
      submitRef.current?.focus();
    }
  }, [failure, setError]);

  const onValid = (values: RequestFormValues) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    formData.set('tenantId', tenantId);
    formData.set('packCode', values.packCode);
    formData.set('effectiveFrom', values.effectiveFrom);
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
      {failure && !namedFailure && (
        <Alert severity="error">
          {failure.formError}
          {failure.requestId && ` Reference: ${failure.requestId}`}
        </Alert>
      )}
      {!failure && Object.keys(errors).length > 0 && (
        <Alert severity="error">Check the highlighted fields.</Alert>
      )}
      <Controller
        name="packCode"
        control={control}
        render={({ field }) => (
          <TextField
            select
            label="Regulatory pack"
            required
            value={field.value}
            onChange={(event) => {
              field.onChange(event.target.value);
            }}
            onBlur={field.onBlur}
            inputRef={field.ref}
            error={Boolean(errors.packCode)}
            helperText={
              errors.packCode?.message ??
              packsNote ??
              (packs.length === 0
                ? 'No active pack is offered for this country.'
                : "Active packs for the institution's country.")
            }
          >
            {packs.map((pack) => (
              <MenuItem key={pack.value} value={pack.value}>
                {pack.label}
              </MenuItem>
            ))}
          </TextField>
        )}
      />
      {bound ? (
        <TextField
          label="Takes effect from"
          type="date"
          required
          {...register('effectiveFrom')}
          error={Boolean(errors.effectiveFrom)}
          helperText={
            errors.effectiveFrom?.message ??
            "After the institution's business date. The pack it replaces ends the day before."
          }
          slotProps={{ inputLabel: { shrink: true } }}
        />
      ) : (
        <Alert severity="info">
          The institution has no pack yet, so this one takes effect on its business date when a
          second person approves it.
        </Alert>
      )}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={cancelHref} variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button ref={submitRef} type="submit" variant="contained" loading={pending}>
          Request pack
        </Button>
      </Box>
    </Box>
  );
}
