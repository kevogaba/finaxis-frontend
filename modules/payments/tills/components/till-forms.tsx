'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftPicker,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import type { Choices } from '../../accounts/settlement-account-service';
import { createTill, updateTill } from '../till-actions';
import { TILL_KINDS, type Till } from '../till-contract';
import {
  CODE_MAX,
  NAME_MAX,
  NEW_TILL,
  newTillSchema,
  settingsOf,
  tillSettingsSchema,
  type NewTillValues,
  type TillSettingsValues,
} from '../till-form';
import { tillPath, TILLS_PATH } from '../till-rules';

const KIND_CHOICES = {
  TILL: "Till (a teller's drawer)",
  VAULT: "Vault (the branch's store of cash)",
} as const;

const limitLabel = (currencyCode: string | null) =>
  currencyCode === null ? 'Most cash it may hold' : `Most cash it may hold (${currencyCode})`;
const TILL_LIMIT = 'Above this the till takes no more cash until some went to the vault.';
const VAULT_LIMIT = 'Optional for a vault.';

/** A new till or vault, empty and ready to be opened. */
export function NewTillForm({
  currencyCode,
  branches,
  contextOrganisationId,
}: {
  /** `null` where this person can't read it: the platform then judges the decimals. */
  currencyCode: string | null;
  branches: Choices;
  contextOrganisationId: string;
}) {
  const schema = useMemo(() => newTillSchema(currencyCode), [currencyCode]);
  const [only] = branches.options;
  const form = useForm<NewTillValues>({
    resolver: zodResolver(schema) as never,
    defaultValues: {
      ...NEW_TILL,
      ...(branches.options.length === 1 && only && { branchId: only.value }),
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const kind = useWatch({ control, name: 'kind' });
  const labels = {
    kind: 'Kind',
    branchId: 'Branch',
    name: 'Name',
    code: 'Code',
    cashLimit: limitLabel(currencyCode),
  };
  const state = useDraftForm(form, {
    action: createTill,
    labels,
    sent: { currencyCode: currencyCode ?? '' },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Add" cancelHref={TILLS_PATH}>
      <DraftSelect
        control={control}
        name="kind"
        label={labels.kind}
        required
        options={TILL_KINDS.map((value) => ({ value, label: KIND_CHOICES[value] }))}
        help="A branch has one vault."
      />
      <DraftPicker
        control={control}
        name="branchId"
        label={labels.branchId}
        required
        options={branches.options}
        help={
          branches.truncated
            ? 'Only the first 500 branches are listed.'
            : 'It can never be moved to another branch.'
        }
      />
      <DraftTextField
        control={control}
        name="name"
        label={labels.name}
        required
        maxLength={NAME_MAX}
        help="Such as Front counter."
      />
      <DraftTextField
        control={control}
        name="code"
        label={labels.code}
        required
        maxLength={CODE_MAX}
        help="Such as TILL-1. It is never used again, not even after the till is closed."
      />
      <DraftTextField
        control={control}
        name="cashLimit"
        label={labels.cashLimit}
        required={kind !== 'VAULT'}
        maxLength={24}
        help={kind === 'VAULT' ? VAULT_LIMIT : TILL_LIMIT}
      />
    </DraftForm>
  );
}

/** The name and the limit, which are all that can change. */
export function EditTillForm({
  till,
  contextOrganisationId,
}: {
  till: Till;
  contextOrganisationId: string;
}) {
  const { id, kind, currencyCode, rowVersion } = till;
  const schema = useMemo(() => tillSettingsSchema(currencyCode, kind), [currencyCode, kind]);
  const form = useForm<TillSettingsValues>({
    resolver: zodResolver(schema) as never,
    defaultValues: settingsOf(till),
  });
  const { control } = form;
  useUnsavedForm(control);
  const labels = { name: 'Name', cashLimit: limitLabel(currencyCode) };
  const state = useDraftForm(form, {
    action: updateTill,
    labels,
    sent: { tillId: id, rowVersion: String(rowVersion), kind, currencyCode },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Save"
      cancelHref={tillPath(id)}
      reloadHref={`${tillPath(id)}/edit`}
    >
      <DraftTextField
        control={control}
        name="name"
        label={labels.name}
        required
        maxLength={NAME_MAX}
      />
      <DraftTextField
        control={control}
        name="cashLimit"
        label={labels.cashLimit}
        required={kind === 'TILL'}
        maxLength={24}
        help={kind === 'VAULT' ? VAULT_LIMIT : TILL_LIMIT}
      />
    </DraftForm>
  );
}
