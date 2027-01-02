'use client';

import { startTransition, useActionState, useEffect, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { useForm, useFormState } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { WizardForm, type WizardStep } from '@/components/data-display/wizard-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import {
  ACCOUNT_ROLES,
  canHoldRole,
  type AccountRole,
  type AccountRoleCode,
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
const TEXT_FIELDS = ['code', 'name', 'description'] as const;

const FIRST: WizardStep = { label: 'The set', helper: 'What the set is called' };

/** The roles by what they are for, at most eight a step. Every role is in exactly one group: the
 * type refuses a missing one, and the unit test a repeated one. */
export const ROLE_STEPS = [
  {
    label: 'Cash',
    helper: 'Money held, on its way or not yet explained',
    roles: [
      'CASH',
      'SETTLEMENT',
      'CLEARING',
      'PAYOUTS_CLEARING',
      'TRANSIT',
      'SUSPENSE',
      'CASH_OVER_SHORT',
    ],
  },
  {
    label: 'Loans',
    helper: 'What members borrow, its interest and its losses',
    roles: [
      'PRINCIPAL',
      'INTEREST_RECEIVABLE',
      'INTEREST_INCOME',
      'INTEREST_IN_SUSPENSE',
      'LOSS_ALLOWANCE',
      'IMPAIRMENT_EXPENSE',
      'RECOVERY_INCOME',
    ],
  },
  {
    label: 'Fees',
    helper: 'Charges, penalties and premiums',
    roles: ['FEES', 'FEES_RECEIVABLE', 'PENALTY_INCOME', 'INSURANCE_PAYABLE'],
  },
  {
    label: "Members' money",
    helper: 'Savings, shares and what is owed to members',
    roles: [
      'MEMBER_DEPOSITS',
      'SAVINGS_DEPOSITS',
      'SHARE_CAPITAL',
      'INTEREST_EXPENSE',
      'INTEREST_PAYABLE',
      'MEMBER_PAYABLE',
      'TAX_PAYABLE',
    ],
  },
  {
    label: 'Reserves',
    helper: 'Surplus and savings set aside',
    roles: ['DIVIDEND_RESERVE', 'DEPOSIT_INTEREST_RESERVE', 'UNCLAIMED_RESERVE'],
  },
] as const satisfies readonly (WizardStep & { roles: readonly AccountRoleCode[] })[];

const STEPS: readonly WizardStep[] = [FIRST, ...ROLE_STEPS];

/** The roles a step asks for: none on the first. */
const rolesAt = (step: number): readonly AccountRole[] => {
  const codes: readonly string[] = ROLE_STEPS[step - 1]?.roles ?? [];
  return codes.flatMap((code) => ROLES.find((role) => role.value === code) ?? []);
};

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
 * Create or edit a mapping set: the text fields, then one optional account for each of the 28
 * roles, a few on each step. One idempotency key per mount, so a retry replays. A save replaces every account.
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
  const [step, setStep] = useState(0);
  const { control, register, handleSubmit, setError, clearErrors, trigger, getValues } =
    useForm<MappingSetFormValues>({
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

  // A refused code, name or description is on the first step: go back to it, whoever is looking.
  const [handled, setHandled] = useState(failure);
  if (failure !== handled) {
    setHandled(failure);
    if (failure && TEXT_FIELDS.some((name) => name in failure.fieldErrors)) setStep(0);
  }
  useEffect(() => {
    if (failure) applyFieldErrors(setError, failure.fieldErrors, [...TEXT_FIELDS]);
  }, [failure, setError]);

  /** Whether every account chosen on a step can still hold its role. */
  const suitable = (at: number) =>
    rolesAt(at).every((role) => {
      const id = getValues(`accounts.${role.value}`);
      const account = accounts.find((candidate) => candidate.id === id);
      return account === undefined || canHoldRole(account, role);
    });

  const onContinue = async () => {
    if (step === 0 && !(await trigger([...TEXT_FIELDS], { shouldFocus: true }))) return;
    if (!suitable(step)) {
      setError('root', { message: UNSUITABLE });
      return;
    }
    clearErrors();
    setStep(step + 1);
  };

  const onValid = (values: MappingSetFormValues) => {
    if (!suitable(step)) {
      setError('root', { message: UNSUITABLE });
      return;
    }
    const chosen = Object.entries(values.accounts).filter(([, id]) => id !== '');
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

  const last = step === STEPS.length - 1;
  const alerts = [
    failure && (
      <Alert key="failure" severity="error">
        {failure.formError}
        {failure.requestId && ` Reference: ${failure.requestId}`}
      </Alert>
    ),
    errors.root?.message && (
      <Alert key="unsuitable" severity="error">
        {errors.root.message}
      </Alert>
    ),
    last && accountsMessage && (
      <Alert key="accounts" severity="error">
        {accountsMessage}
      </Alert>
    ),
    step > 0 && truncated && (
      <Alert key="truncated" severity="info">
        {TRUNCATED}
      </Alert>
    ),
  ].filter(Boolean);

  return (
    <WizardForm
      label={draft ? 'Edit mapping set' : 'New mapping set'}
      steps={STEPS}
      active={step}
      onSubmit={(event) => {
        if (last) {
          void handleSubmit(onValid)(event);
          return;
        }
        event.preventDefault();
        void onContinue();
      }}
      onBack={() => {
        clearErrors('root');
        setStep(step - 1);
      }}
      cancelHref={cancelHref}
      submitLabel={draft ? 'Save changes' : 'Create draft'}
      pending={pending}
      alerts={alerts.length > 0 ? alerts : undefined}
    >
      {step === 0 ? (
        <>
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
        </>
      ) : (
        <>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Leave a role blank if your posting rules don&apos;t use it. Each list shows only the
            accounts that can hold the role.
          </Typography>
          {rolesAt(step).map((role) => (
            <RoleAccountPicker
              key={role.value}
              control={control}
              trigger={trigger}
              role={role}
              accounts={accounts}
            />
          ))}
        </>
      )}
    </WizardForm>
  );
}
