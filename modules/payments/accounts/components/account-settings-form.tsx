'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { updateAccountSettings } from '../settlement-account-actions';
import type { SettlementAccount } from '../settlement-account-contract';
import {
  NAME_MAX,
  settingsDefaults,
  settingsFormSchema,
  type SettingsFormValues,
} from '../settlement-account-form';
import { accountPath } from '../settlement-account-rules';
import type { LayoutChoices } from '../settlement-account-service';
import { SettingsFields, settingsLabels } from './settings-fields';

/** What may change about an account in use, without a second person. */
export function AccountSettingsForm({
  account,
  layouts,
  contextOrganisationId,
}: {
  account: SettlementAccount;
  layouts: LayoutChoices;
  contextOrganisationId: string;
}) {
  const { currencyCode, id, rowVersion } = account;
  const schema = useMemo(() => settingsFormSchema(currencyCode), [currencyCode]);
  const form = useForm<SettingsFormValues>({
    resolver: zodResolver(schema) as never,
    defaultValues: settingsDefaults(account),
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: updateAccountSettings,
    labels: { name: 'Name', ...settingsLabels(currencyCode) },
    sent: { accountId: id, rowVersion: String(rowVersion), currencyCode },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Save"
      cancelHref={accountPath(id)}
      reloadHref={`${accountPath(id)}/edit`}
    >
      <DraftTextField control={control} name="name" label="Name" required maxLength={NAME_MAX} />
      <SettingsFields control={control} currencyCode={currencyCode} layouts={layouts} />
    </DraftForm>
  );
}
