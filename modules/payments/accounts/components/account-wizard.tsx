'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { DescriptionList } from '@/components/data-display/description-list';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { SelectOption } from '@/lib/countries';
import {
  DraftPicker,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import {
  DraftWizard,
  type DraftStep,
} from '@/modules/members/applications/components/draft-wizard';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { proposeAccount } from '../settlement-account-actions';
import { ACCOUNT_KINDS } from '../settlement-account-contract';
import {
  ACCOUNT_DEFAULTS,
  accountFormSchema,
  CODE_MAX,
  enteredLimit,
  NAME_MAX,
  NUMBER_MAX,
  PROVIDER_MAX,
  type AccountFormValues,
} from '../settlement-account-form';
import { ACCOUNTS_PATH, KIND_CHOICES, KIND_LABELS, limitsText } from '../settlement-account-rules';
import type { Choices, LayoutChoices } from '../settlement-account-service';
import { SettingsFields, settingsLabels, withLimits } from './settings-fields';

const ACCOUNT_LABELS = {
  name: 'Name',
  code: 'Code',
  kind: 'Kind',
  branchId: 'Branch',
  providerCode: 'Bank or provider',
  accountNumber: 'Account number',
  mappingSetId: 'Account mapping set',
} as const;

const labelOf = (options: readonly SelectOption[] | undefined, value: string) =>
  options?.find((option) => option.value === value)?.label;

interface AccountWizardProps {
  currencyCode: string;
  branches: Choices;
  mappingSets: Choices;
  layouts: LayoutChoices;
  contextOrganisationId: string;
}

/** A new bank account, float or cheque clearing account, which waits for a second person. */
export function AccountWizard({
  currencyCode,
  branches,
  mappingSets,
  layouts,
  contextOrganisationId,
}: AccountWizardProps) {
  const schema = useMemo(() => accountFormSchema(currencyCode), [currencyCode]);
  const form = useForm<AccountFormValues>({
    // The form holds '' for a choice not made yet, which the schema refuses.
    resolver: zodResolver(schema) as never,
    defaultValues: ACCOUNT_DEFAULTS,
  });
  const { control } = form;
  useUnsavedForm(control);
  const values = useWatch({ control }) as AccountFormValues;
  const kind = ACCOUNT_KINDS.find((value) => value === values.kind);

  const steps: DraftStep<AccountFormValues>[] = [
    {
      label: 'The account',
      helper: 'What it is and where it is booked',
      labels: ACCOUNT_LABELS,
      content: (
        <>
          <DraftTextField
            control={control}
            name="name"
            label={ACCOUNT_LABELS.name}
            required
            maxLength={NAME_MAX}
            help="What staff call it, such as Main collection account."
          />
          <DraftTextField
            control={control}
            name="code"
            label={ACCOUNT_LABELS.code}
            required
            maxLength={CODE_MAX}
            help="Your own short code, such as MAIN_BANK. It can never be changed or used again."
          />
          <DraftSelect
            control={control}
            name="kind"
            label={ACCOUNT_LABELS.kind}
            required
            options={ACCOUNT_KINDS.map((value) => ({ value, label: KIND_CHOICES[value] }))}
          />
          <DraftPicker
            control={control}
            name="branchId"
            label={ACCOUNT_LABELS.branchId}
            required
            options={branches.options}
            help={withLimits('The branch that keeps it.', branches, 'branches')}
          />
          <DraftTextField
            control={control}
            name="providerCode"
            label={ACCOUNT_LABELS.providerCode}
            maxLength={PROVIDER_MAX}
            help="Optional. The name you use for the bank or mobile money provider."
          />
          <DraftTextField
            control={control}
            name="accountNumber"
            label={ACCOUNT_LABELS.accountNumber}
            maxLength={NUMBER_MAX}
            help="Optional. Once saved, only its last digits are ever shown."
          />
          <DraftPicker
            control={control}
            name="mappingSetId"
            label={ACCOUNT_LABELS.mappingSetId}
            required
            options={mappingSets.options}
            help={withLimits(
              'Its “Settlement” account is the ledger account this money is booked to. Each bank account or float needs its own.',
              mappingSets,
              'approved mapping sets',
            )}
          />
        </>
      ),
    },
    {
      label: 'Statements and files',
      helper: 'Layouts, and how much to keep',
      labels: settingsLabels(currencyCode),
      content: <SettingsFields control={control} currencyCode={currencyCode} layouts={layouts} />,
    },
    {
      label: 'Check',
      helper: 'Then send it for approval',
      labels: {},
      content: (
        <DescriptionList
          items={[
            { label: 'Name', value: values.name },
            { label: 'Code', value: values.code.trim().toUpperCase() },
            { label: 'Kind', value: kind ? KIND_LABELS[kind] : '—' },
            { label: 'Branch', value: labelOf(branches.options, values.branchId) ?? '—' },
            { label: 'Bank or provider', value: values.providerCode || 'Not recorded' },
            { label: 'Account number', value: values.accountNumber || 'Not recorded' },
            {
              label: 'Account mapping set',
              value: labelOf(mappingSets.options, values.mappingSetId) ?? '—',
            },
            {
              label: 'Statement layout',
              value: labelOf(layouts.statements?.options, values.statementLayoutId) ?? 'None',
            },
            {
              label: 'Statement every working day',
              value: values.statementExpected === 'true' ? 'Yes' : 'No',
            },
            {
              label: 'Payment file layout',
              value: labelOf(layouts.payouts?.options, values.payoutLayoutId) ?? 'None',
            },
            {
              label: 'To keep',
              value: limitsText(
                // Every step renders on each key press, before the amounts are checked.
                enteredLimit(values.floatMinimum, currencyCode),
                enteredLimit(values.floatMaximum, currencyCode),
                currencyCode,
              ),
            },
          ]}
        />
      ),
    },
  ];

  const state = useDraftForm(form, {
    action: proposeAccount,
    labels: { ...ACCOUNT_LABELS, ...settingsLabels(currencyCode) },
    sent: { currencyCode },
    contextOrganisationId,
  });

  return (
    <DraftWizard
      label="New account"
      form={form}
      state={state}
      steps={steps}
      submitLabel="Send for approval"
      cancelHref={ACCOUNTS_PATH}
      reloadHref={ACCOUNTS_PATH}
      reloadLabel="See the accounts"
    />
  );
}
