'use client';

import { startTransition, useActionState, useEffect, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Controller, useForm, useWatch, type FieldPath } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { z } from 'zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { createAccountAction, updateAccountAction } from '../chart-actions';
import type { GlAccount } from '../chart-contract';
import { accountEditFormSchema, accountFormSchema } from '../chart-form-schema';
import {
  ACCOUNT_CLASSES,
  ACCOUNT_USAGES,
  CONTROL_SUBLEDGER_KINDS,
  DESIGNATION_HELP,
  BALANCE_WATCH_KINDS,
  DESIGNATIONS,
  labelFor,
  type ReferenceTable,
} from '../../reference-data';

/** The form as React Hook Form holds it (the schema's input) and as it submits (its output). */
type FormInput = z.input<typeof accountFormSchema>;
type FormOutput = z.output<typeof accountFormSchema>;

type FormField = FieldPath<FormInput>;

const FIELDS: readonly FormField[] = [
  'code',
  'name',
  'accountClass',
  'usage',
  'parentAccountId',
  'description',
  'isContraAccount',
  'manualPostingAllowed',
  'isControlAccount',
  'controlSubledgerKind',
  'currencyCode',
  'designation',
  'balanceWatch',
  'isMonetary',
];

/** The fields an edit may change (`UpdateGlAccountRequest`); the class and contra flag are fixed. */
const EDITABLE_FIELDS: readonly FormField[] = FIELDS.filter(
  (name) => name !== 'accountClass' && name !== 'isContraAccount',
);

const NOTHING_CHANGED = "You haven't changed anything yet.";

// Mirrors ReasonDialog's own catch: never `caught.message`, which may carry detail unsafe to show.
const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

interface AccountFormProps {
  /** Edit: the account's stored values. Its code, class and contra flag show as they are stored;
   * only the fields that changed are sent. Absent: the create form. */
  account?: GlAccount;
  /** The organisation the page rendered for, so a Server Action refuses a stale submit. */
  contextOrganisationId?: string;
  /** Where Cancel goes. */
  cancelHref: string;
  /** Create only: the parent the form starts with (a valid account id from `?parent=`). */
  initialParentAccountId?: string;
}

function defaultsFor(account: GlAccount | undefined, parentAccountId?: string): FormInput {
  return {
    code: account?.code ?? '',
    name: account?.name ?? '',
    accountClass: account?.accountClass ?? '',
    usage: account?.usage ?? '',
    parentAccountId: account?.parentAccountId ?? parentAccountId ?? '',
    description: account?.description ?? '',
    isContraAccount: account?.isContraAccount ?? false,
    manualPostingAllowed: account?.manualPostingAllowed ?? false,
    isControlAccount: account?.isControlAccount ?? false,
    controlSubledgerKind: account?.controlSubledgerKind ?? '',
    currencyCode: account?.currencyCode ?? '',
    designation: account?.designation ?? '',
    balanceWatch: account?.balanceWatch ?? '',
    isMonetary: account?.isMonetary ?? true,
  };
}

const flagText = (value: boolean) => (value ? 'true' : 'false');

/**
 * The create form's wire fields. A checkbox always sends its explicit value, since an absent flag
 * reads as false on create. Monetary is left to the platform's default by class (not sent).
 */
function createFields(values: FormOutput): Record<string, string> {
  return {
    code: values.code,
    name: values.name,
    accountClass: values.accountClass,
    usage: values.usage,
    parentAccountId: values.parentAccountId ?? '',
    description: values.description ?? '',
    isContraAccount: flagText(values.isContraAccount ?? false),
    manualPostingAllowed: flagText(values.manualPostingAllowed ?? false),
    isControlAccount: flagText(values.isControlAccount ?? false),
    controlSubledgerKind: values.controlSubledgerKind ?? '',
    currencyCode: values.currencyCode ?? '',
    designation: values.designation ?? '',
    balanceWatch: values.balanceWatch ?? '',
  };
}

/**
 * The edit's changed fields only. An unchecked box that was checked is sent as an explicit 'false':
 * on update an absent boolean means "not sent" (contract B.3).
 */
function changedFields(account: GlAccount, values: FormOutput): Record<string, string> {
  const before = defaultsFor(account);
  const changes: Record<string, string> = {};
  for (const name of EDITABLE_FIELDS) {
    const next = values[name];
    if (next === before[name]) continue;
    changes[name] = typeof next === 'boolean' ? flagText(next) : (next ?? '');
  }
  return changes;
}

/**
 * Create and edit an account (spec §10.3 pattern, as the branch draft form): React Hook Form with
 * the zod resolver; server field errors merge back with `applyFieldErrors`. One idempotency key per
 * mount: a retry after a failure replays safely, and success redirects to the record.
 */
export function AccountForm({
  account,
  contextOrganisationId,
  cancelHref,
  initialParentAccountId,
}: AccountFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FormInput, unknown, FormOutput>({
    // The create schema, except an edit keeps a reference code the build does not list (see
    // accountEditFormSchema). The platform still checks the PATCH subset (accountEditSchema) on the
    // server, which names a blank currency.
    resolver: zodResolver(account ? accountEditFormSchema : accountFormSchema),
    defaultValues: defaultsFor(account, initialParentAccountId),
  });
  useUnsavedForm(control);
  const designation = useWatch({ control, name: 'designation' }) ?? '';
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await (account
          ? updateAccountAction(account.id, previous, formData)
          : createAccountAction(previous, formData));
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

  // Applied from an effect: the field errors and the Alert commit together (as BranchDraftForm).
  useEffect(() => {
    if (!failure) return;
    applyFieldErrors(setError, failure.fieldErrors, FIELDS);
  }, [failure, setError]);

  const onValid = (values: FormOutput) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    if (account) {
      const changes = changedFields(account, values);
      // Cleared on the next submit (react-hook-form's root errors don't persist).
      if (Object.keys(changes).length === 0) {
        setError('root', { message: NOTHING_CHANGED });
        return;
      }
      for (const [name, value] of Object.entries(changes)) formData.set(name, value);
    } else {
      for (const [name, value] of Object.entries(createFields(values))) formData.set(name, value);
    }
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

  // An active account keeps only its name, description and monetary flag editable (contract B.3).
  const locked = account?.status === 'ACTIVE';

  const referenceSelect = (
    name: 'accountClass' | 'usage' | 'controlSubledgerKind' | 'designation' | 'balanceWatch',
    label: string,
    table: ReferenceTable,
    options: { required: boolean; none?: string; helper?: string; locked?: boolean },
  ) => (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <TextField
          select
          label={label}
          required={options.required}
          disabled={options.locked ?? locked}
          name={field.name}
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          inputRef={field.ref}
          error={Boolean(errors[name])}
          helperText={errors[name]?.message ?? options.helper}
        >
          {options.none !== undefined && <MenuItem value="">{options.none}</MenuItem>}
          {table.map((entry) => (
            <MenuItem key={entry.value} value={entry.value}>
              {entry.label}
            </MenuItem>
          ))}
          {/* A stored code the table does not list stays selectable, labelled by its code. */}
          {field.value !== '' && !table.some((entry) => entry.value === field.value) && (
            <MenuItem value={field.value}>{field.value}</MenuItem>
          )}
        </TextField>
      )}
    />
  );

  const flag = (
    name: 'isContraAccount' | 'manualPostingAllowed' | 'isControlAccount' | 'isMonetary',
    label: string,
    disabled = false,
  ) => (
    <Controller
      name={name}
      control={control}
      render={({ field }) => {
        const message = errors[name]?.message;
        const helperId = `${name}-error`;
        return (
          <FormControl error={Boolean(message)}>
            <FormControlLabel
              label={label}
              control={
                <Checkbox
                  name={field.name}
                  checked={field.value === true}
                  disabled={disabled}
                  onChange={(event) => {
                    field.onChange(event.target.checked);
                  }}
                  slotProps={{
                    input: {
                      ref: field.ref,
                      'aria-invalid': message ? true : undefined,
                      'aria-describedby': message ? helperId : undefined,
                    },
                  }}
                />
              }
            />
            {message && <FormHelperText id={helperId}>{message}</FormHelperText>}
          </FormControl>
        );
      }}
    />
  );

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
      {errors.root?.message && <Alert severity="info">{errors.root.message}</Alert>}
      <TextField
        label="Code"
        required
        disabled={locked}
        {...register('code')}
        error={Boolean(errors.code)}
        helperText={
          errors.code?.message ??
          'Letters, digits, dots, underscores or hyphens. Up to 32 characters, e.g. 1000.CASH.'
        }
        slotProps={{ htmlInput: { maxLength: 32, spellCheck: false } }}
      />
      <TextField
        label="Name"
        required
        {...register('name')}
        error={Boolean(errors.name)}
        helperText={errors.name?.message}
        slotProps={{ htmlInput: { maxLength: 200 } }}
      />
      {account ? (
        <TextField
          label="Account class"
          value={labelFor(ACCOUNT_CLASSES, account.accountClass)}
          disabled
          helperText="An account's class can't change."
        />
      ) : (
        referenceSelect('accountClass', 'Account class', ACCOUNT_CLASSES, { required: true })
      )}
      {referenceSelect('usage', 'Usage', ACCOUNT_USAGES, { required: true })}
      <TextField
        label="Parent account ID"
        disabled={locked}
        {...register('parentAccountId')}
        error={Boolean(errors.parentAccountId)}
        helperText={
          errors.parentAccountId?.message ??
          'Optional. Paste the parent account ID; leave it blank for a top-level account.'
        }
        slotProps={{ htmlInput: { spellCheck: false } }}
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
      <TextField
        label="Currency code"
        disabled={locked}
        {...register('currencyCode')}
        error={Boolean(errors.currencyCode)}
        helperText={
          errors.currencyCode?.message ??
          (account
            ? 'Three letters, such as KES.'
            : 'Optional. Three letters, such as KES. Leave it blank for the organisation currency.')
        }
        slotProps={{
          htmlInput: { maxLength: 3, spellCheck: false, autoCapitalize: 'characters' },
        }}
      />
      {referenceSelect('designation', 'Designation', DESIGNATIONS, {
        required: false,
        none: 'None',
        helper: DESIGNATION_HELP[designation] ?? DESIGNATION_HELP[''],
      })}
      {referenceSelect('balanceWatch', 'Balance watch', BALANCE_WATCH_KINDS, {
        required: false,
        // An active account may still change it.
        locked: false,
        none: 'None',
        helper:
          'Optional. For an account that should return to zero. Needs a postable asset or liability account that is not a control account.',
      })}
      {referenceSelect('controlSubledgerKind', 'Control sub-ledger kind', CONTROL_SUBLEDGER_KINDS, {
        required: false,
        none: 'None',
        helper: 'Optional. Used for a control account.',
      })}
      <Box sx={{ display: 'grid', gap: 1 }}>
        {flag('manualPostingAllowed', 'Manual posting allowed', locked)}
        {flag('isControlAccount', 'Control account', locked)}
        {flag('isContraAccount', 'Contra account', Boolean(account))}
        {account && flag('isMonetary', 'Monetary')}
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={cancelHref} variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" loading={pending}>
          {account ? 'Save changes' : 'Create draft'}
        </Button>
      </Box>
    </Box>
  );
}
