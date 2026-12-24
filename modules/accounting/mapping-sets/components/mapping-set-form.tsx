'use client';

import { startTransition, useActionState, useEffect, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { useForm, useFormState } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import {
  ACCOUNT_ROLES,
  canHoldRole,
  type AccountRole,
  type MappableAccount,
} from '../account-roles';
import { amendMappingSetAction, createMappingSetAction } from '../mapping-actions';
import { mappingSetFormSchema, type MappingSetFormValues } from '../mapping-form-schema';
import { RoleAccountPicker } from './role-account-picker';

const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";
const TRUNCATED =
  "The chart has more accounts than this form can list, so only the first 500 by code are offered. If you can't find an account, check its code in the chart of accounts.";
const UNSUITABLE = "One role has an account it can't use any more. Choose another, or clear it.";

const ROLES: readonly AccountRole[] = ACCOUNT_ROLES;

interface MappingSetFormProps {
  /** Edit: the draft being changed. Its code is fixed. */
  draft?: { id: string; rowVersion: number; code: string };
  /** What the form starts with: the draft's values, or those of the set being copied. */
  initial?: { name: string; description: string; accounts: Record<string, string> };
  accounts: readonly MappableAccount[];
  truncated: boolean;
  cancelHref: string;
  contextOrganisationId?: string;
}

/**
 * Create or edit a mapping set: the text fields, then one optional account for each of the 18
 * roles. One idempotency key per mount, so a retry replays. A save replaces every account.
 */
export function MappingSetForm({
  draft,
  initial,
  accounts,
  truncated,
  cancelHref,
  contextOrganisationId,
}: MappingSetFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { control, register, handleSubmit, setError, trigger } = useForm<MappingSetFormValues>({
    resolver: zodResolver(mappingSetFormSchema),
    defaultValues: {
      code: draft?.code ?? '',
      name: initial?.name ?? '',
      description: initial?.description ?? '',
      accounts: Object.fromEntries(
        ROLES.map((role) => [role.value, initial?.accounts[role.value] ?? '']),
      ),
    },
  });
  useUnsavedForm(control);
  const { errors } = useFormState({ control });
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await (draft
          ? amendMappingSetAction(draft.id, previous, formData)
          : createMappingSetAction(previous, formData));
      } catch (caught) {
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
    if (failure) applyFieldErrors(setError, failure.fieldErrors, ['code', 'name', 'description']);
  }, [failure, setError]);

  const onValid = (values: MappingSetFormValues) => {
    const chosen = Object.entries(values.accounts).filter(([, id]) => id !== '');
    const unsuitable = ROLES.find((role) => {
      const account = accounts.find((candidate) => candidate.id === values.accounts[role.value]);
      return account !== undefined && !canHoldRole(account, role);
    });
    if (unsuitable) {
      setError('root', { message: UNSUITABLE });
      return;
    }
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    if (draft) formData.set('rowVersion', String(draft.rowVersion));
    else formData.set('code', values.code);
    formData.set('name', values.name);
    formData.set('description', values.description);
    formData.set('accounts', JSON.stringify(Object.fromEntries(chosen)));
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

  // The rule "at least one account" belongs to the whole list, so its message sits above it.
  const listMessage: unknown = errors.accounts?.message;
  const accountsMessage = typeof listMessage === 'string' ? listMessage : null;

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
      {errors.root?.message && <Alert severity="error">{errors.root.message}</Alert>}
      <Box sx={{ display: 'grid', gap: 4, maxWidth: 640 }}>
        <TextField
          label="Code"
          required
          disabled={draft !== undefined}
          {...register('code')}
          error={Boolean(errors.code)}
          helperText={
            errors.code?.message ??
            (draft
              ? "A set's code can't change."
              : 'Capital letters, digits, dots, underscores or hyphens, e.g. KE-LOANS-1. Once the set is approved, its code can never be used again.')
          }
          slotProps={{ htmlInput: { maxLength: 64, spellCheck: false } }}
        />
        <TextField
          label="Name"
          required
          {...register('name')}
          error={Boolean(errors.name)}
          helperText={errors.name?.message}
          slotProps={{ htmlInput: { maxLength: 200 } }}
        />
        <TextField
          label="Description"
          multiline
          minRows={2}
          {...register('description')}
          error={Boolean(errors.description)}
          helperText={errors.description?.message}
          slotProps={{ htmlInput: { maxLength: 1000 } }}
        />
      </Box>
      <Box component="section" aria-labelledby="mapping-roles-heading">
        <Typography id="mapping-roles-heading" component="h2" variant="h5">
          Accounts by role
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
          Choose the account each role posts to. Leave a role blank if your posting rules don&apos;t
          use it. Each list shows only the accounts that can hold the role.
        </Typography>
        {truncated && (
          <Alert severity="info" sx={{ mt: 3 }}>
            {TRUNCATED}
          </Alert>
        )}
        {accountsMessage && (
          <Alert severity="error" sx={{ mt: 3 }}>
            {accountsMessage}
          </Alert>
        )}
        <Box
          sx={{
            display: 'grid',
            gap: 4,
            mt: 4,
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' },
          }}
        >
          {ROLES.map((role) => (
            <RoleAccountPicker
              key={role.value}
              control={control}
              trigger={trigger}
              role={role}
              accounts={accounts}
            />
          ))}
        </Box>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={cancelHref} variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" loading={pending}>
          {draft ? 'Save changes' : 'Create draft'}
        </Button>
      </Box>
    </Box>
  );
}
