'use client';

import { startTransition, useActionState, useEffect, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm, useFormState } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { classifyAccountAction } from '../classification-actions';
import {
  classificationFormSchema,
  type ClassificationField,
  type ClassificationItem,
} from '../classification-rules';

const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

interface ClassificationFormProps {
  accountId: string;
  fields: readonly ClassificationField[];
  /** Everything held when the page opened, lines no longer in force included. */
  opened: readonly ClassificationItem[];
  contextOrganisationId?: string;
  cancelHref: string;
}

/**
 * One line for each statement and return form. A save replaces the whole set, and the platform
 * decides whether a required one is missing: a draft may be saved without it. With no field, a save
 * still removes the lines that no longer apply.
 */
export function ClassificationForm({
  accountId,
  fields,
  opened,
  contextOrganisationId,
  cancelHref,
}: ClassificationFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { control, handleSubmit, setError } = useForm<{ lines: string[] }>({
    resolver: zodResolver(classificationFormSchema),
    defaultValues: { lines: fields.map((field) => field.value) },
  });
  useUnsavedForm(control);
  const { errors } = useFormState({ control });
  // The resolver puts an error on the whole list under `root`; the action's is set on it directly.
  const linesError = errors.lines?.root?.message ?? errors.lines?.message;
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await classifyAccountAction(previous, formData);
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
    if (failure) {
      applyFieldErrors(setError, { lines: failure.fieldErrors.items }, ['lines']);
    }
  }, [failure, setError]);

  const onValid = ({ lines }: { lines: string[] }) => {
    const items = fields.flatMap(({ scheme, statementCode }, index) =>
      lines[index] ? [{ scheme, statementCode, lineId: lines[index] }] : [],
    );
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    formData.set('accountId', accountId);
    formData.set('opened', JSON.stringify(opened));
    formData.set('items', JSON.stringify(items));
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
      {linesError && <Alert severity="error">{linesError}</Alert>}
      {fields.length === 0 && (
        <Alert severity="info">
          There are no lines to choose from. Saving removes the lines this account still holds,
          which no longer apply.
        </Alert>
      )}
      {fields.map((field, index) => (
        <Controller
          key={`${field.scheme}|${field.statementCode}`}
          name={`lines.${index}`}
          control={control}
          render={({ field: input }) => (
            <Autocomplete
              options={field.options}
              value={field.options.find((option) => option.id === input.value) ?? null}
              onChange={(_event, option) => {
                input.onChange(option?.id ?? '');
              }}
              // Undefined, not an empty name: MUI renders a heading for every group it is given.
              groupBy={
                field.options.some((option) => option.group !== null)
                  ? (option) => option.group ?? 'Other'
                  : undefined
              }
              getOptionKey={(option) => option.id}
              isOptionEqualToValue={(option, chosen) => option.id === chosen.id}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label={field.title}
                  inputRef={input.ref}
                  onBlur={input.onBlur}
                  helperText={field.hint}
                />
              )}
            />
          )}
        />
      ))}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={cancelHref} variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" loading={pending}>
          Save reporting lines
        </Button>
      </Box>
    </Box>
  );
}
