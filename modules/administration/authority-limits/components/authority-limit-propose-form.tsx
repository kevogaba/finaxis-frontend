'use client';

import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult, FormAction } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { proposeAuthorityLimit } from '../authority-limit-actions';
import {
  AUTHORITY_OPERATION_CLASSES,
  AUTHORITY_SUBJECT_TYPES,
  type AuthoritySubjectType,
} from '../authority-limit-contract';
import {
  authorityLimitFormSchema,
  type AuthorityLimitFormValues,
} from '../authority-limit-form-rules';
import { ACT_LABELS, SUBJECT_TYPE_LABELS } from '../authority-limit-rules';

/** The fields the server can name a failure on (the form's own, in order). */
const FIELDS = [
  'subjectType',
  'roleId',
  'userId',
  'operationClass',
  'maxAmount',
  'effectiveFrom',
  'effectiveTo',
] as const;

const FIELD_LABELS: Record<(typeof FIELDS)[number], string> = {
  subjectType: 'Subject',
  roleId: 'Role',
  userId: 'Person',
  operationClass: 'Act',
  maxAmount: 'Maximum amount',
  effectiveFrom: 'In force from',
  effectiveTo: 'In force to',
};

/** Mirrors the branch form's catch: never `caught.message` (AGENTS.md, the I1 defect class). */
const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

export interface PickerOption {
  id: string;
  label: string;
}

export interface AuthorityLimitProposeFormProps {
  roles: readonly PickerOption[];
  /** Said under the Role field when the picker holds only one page of roles. */
  roleNote: string | null;
  people: readonly PickerOption[];
  /** Said under the Person field: a page's cap, or why people can't be listed here. */
  peopleNote: string | null;
  /** The subject the form opens on: a role when roles can be chosen, else a person. */
  defaultSubjectType: AuthoritySubjectType;
  /** The institution's functional currency: shown, never typed (the platform checks it). */
  currencyCode: string;
  /** The caller's own user id, to tell the self rule apart before the platform refuses. */
  callerId: string;
  /** Whether the caller holds `user.assign_self` tenant-wide (the self rule's second code). */
  canAssignSelf: boolean;
  /** The ACTIVE roles the caller holds, which the self rule also covers. */
  heldRoleIds: readonly string[];
  /** The organisation the page rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
  action?: FormAction;
}

const SELF_NOTE =
  'This limit is on you or a role you hold, so proposing it needs the permission to assign access to yourself.';

/**
 * Proposes an authority limit (React Hook Form and the zod resolver, AGENTS.md). One idempotency key
 * per mount: a retry after a failure replays. Server field errors return to their field; a success
 * opens the new limit's record.
 */
export function AuthorityLimitProposeForm({
  roles,
  roleNote,
  people,
  peopleNote,
  defaultSubjectType,
  currencyCode,
  callerId,
  canAssignSelf,
  heldRoleIds,
  contextOrganisationId,
  action = proposeAuthorityLimit,
}: AuthorityLimitProposeFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<AuthorityLimitFormValues>({
    resolver: zodResolver(authorityLimitFormSchema),
    defaultValues: {
      subjectType: defaultSubjectType,
      roleId: '',
      userId: '',
      operationClass: 'JOURNAL_APPROVE',
      maxAmount: '',
      effectiveFrom: '',
      effectiveTo: '',
    },
  });
  useUnsavedForm(control);
  const subjectType = useWatch({ control, name: 'subjectType' });
  const roleId = useWatch({ control, name: 'roleId' });
  const userId = useWatch({ control, name: 'userId' });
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

  // The self rule, as the platform applies it: a person limit on the caller, or a role the caller
  // holds, needs `user.assign_self` tenant-wide. There is no submit then, and the form says why.
  const isSelf =
    subjectType === 'USER' ? userId === callerId : heldRoleIds.includes(roleId) && roleId !== '';
  const selfBlocked = isSelf && !canAssignSelf;

  // A failed submit's field error takes focus; a failure that names no field leaves the button.
  useEffect(() => {
    if (!failure) return;
    applyFieldErrors(setError, failure.fieldErrors, FIELDS);
    if (!FIELDS.some((name) => failure.fieldErrors[name] !== undefined)) {
      submitRef.current?.focus();
    }
  }, [failure, setError]);

  const onValid = (values: AuthorityLimitFormValues) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    formData.set('currencyCode', currencyCode);
    for (const name of FIELDS) formData.set(name, values[name]);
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
      {selfBlocked && <Alert severity="warning">{SELF_NOTE}</Alert>}
      <Controller
        name="subjectType"
        control={control}
        render={({ field }) => (
          <TextField
            select
            label="Subject"
            value={field.value}
            onChange={(event) => {
              field.onChange(event.target.value);
            }}
            onBlur={field.onBlur}
            inputRef={field.ref}
            error={Boolean(errors.subjectType)}
            helperText={
              errors.subjectType?.message ??
              'A role limit covers everyone who holds the role. A person limit replaces their roles.'
            }
          >
            {AUTHORITY_SUBJECT_TYPES.map((type) => (
              <MenuItem key={type} value={type}>
                {SUBJECT_TYPE_LABELS[type]}
              </MenuItem>
            ))}
          </TextField>
        )}
      />
      {subjectType === 'ROLE' ? (
        <Controller
          name="roleId"
          control={control}
          render={({ field }) => (
            <Autocomplete
              options={roles}
              value={roles.find((role) => role.id === field.value) ?? null}
              onChange={(_event, role) => {
                field.onChange(role?.id ?? '');
              }}
              getOptionLabel={(role) => role.label}
              isOptionEqualToValue={(option, selected) => option.id === selected.id}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Role"
                  required
                  inputRef={field.ref}
                  onBlur={field.onBlur}
                  error={Boolean(errors.roleId)}
                  helperText={errors.roleId?.message ?? roleNote ?? 'Active roles, by name.'}
                />
              )}
            />
          )}
        />
      ) : (
        <Controller
          name="userId"
          control={control}
          render={({ field }) => (
            <Autocomplete
              options={people}
              value={people.find((person) => person.id === field.value) ?? null}
              onChange={(_event, person) => {
                field.onChange(person?.id ?? '');
              }}
              getOptionLabel={(person) => person.label}
              isOptionEqualToValue={(option, selected) => option.id === selected.id}
              noOptionsText="No active members to choose"
              renderInput={(params) => (
                <TextField
                  {...params}
                  label="Person"
                  required
                  inputRef={field.ref}
                  onBlur={field.onBlur}
                  error={Boolean(errors.userId)}
                  helperText={errors.userId?.message ?? peopleNote ?? 'Active members, by name.'}
                />
              )}
            />
          )}
        />
      )}
      <Controller
        name="operationClass"
        control={control}
        render={({ field }) => (
          <TextField
            select
            label="Act"
            value={field.value}
            onChange={(event) => {
              field.onChange(event.target.value);
            }}
            onBlur={field.onBlur}
            inputRef={field.ref}
            error={Boolean(errors.operationClass)}
            helperText={errors.operationClass?.message}
          >
            {AUTHORITY_OPERATION_CLASSES.map((act) => (
              <MenuItem key={act} value={act}>
                {ACT_LABELS[act]}
              </MenuItem>
            ))}
          </TextField>
        )}
      />
      <TextField
        label="Maximum amount"
        required
        {...register('maxAmount')}
        error={Boolean(errors.maxAmount)}
        helperText={
          errors.maxAmount?.message ??
          `In ${currencyCode}, the institution's currency. Up to 17 digits before the point and 6 after it.`
        }
        slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' } }}
      />
      <TextField
        label="Currency"
        value={currencyCode}
        helperText="The institution's currency. Limits are set in it."
        slotProps={{ htmlInput: { readOnly: true } }}
      />
      <TextField
        label="In force from"
        type="date"
        required
        {...register('effectiveFrom')}
        error={Boolean(errors.effectiveFrom)}
        helperText={errors.effectiveFrom?.message ?? 'The business date or later.'}
        slotProps={{ inputLabel: { shrink: true } }}
      />
      <TextField
        label="In force to (optional)"
        type="date"
        {...register('effectiveTo')}
        error={Boolean(errors.effectiveTo)}
        helperText={errors.effectiveTo?.message ?? 'Leave it blank to keep the limit open.'}
        slotProps={{ inputLabel: { shrink: true } }}
      />
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button
          component={NextLink}
          href="/admin/authority-limits"
          variant="outlined"
          disabled={pending}
        >
          Cancel
        </Button>
        {!selfBlocked && (
          <Button ref={submitRef} type="submit" variant="contained" loading={pending}>
            Propose limit
          </Button>
        )}
      </Box>
    </Box>
  );
}
