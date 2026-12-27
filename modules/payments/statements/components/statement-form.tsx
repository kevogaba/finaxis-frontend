'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { FormAction } from '@/lib/api/action-result';
import { FileField } from '@/modules/members/applications/components/document-form';
import {
  DraftForm,
  DraftPicker,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { withLimits } from '../../accounts/components/settings-fields';
import type { Choices } from '../../accounts/settlement-account-service';
import { importStatement } from '../statement-actions';
import { FILE_HELP, statementFormSchema, type StatementFormValues } from '../statement-form';
import { STATEMENTS_PATH } from '../statement-rules';

const LABELS = { accountId: 'Account', from: 'First day', to: 'Last day', file: 'File' } as const;

/** One statement: whose account, which days, and the file. */
export function StatementForm({
  accounts,
  accountId,
  today,
  contextOrganisationId,
}: {
  accounts: Choices;
  /** The account to start with, when its page or a refused file sent the reader here. */
  accountId: string;
  /** Today's business date, `yyyy-mm-dd`. */
  today: string;
  contextOrganisationId: string;
}) {
  const only = accounts.options.length === 1 ? accounts.options[0]?.value : undefined;
  const asked = accounts.options.find(({ value }) => value === accountId)?.value;
  const form = useForm<StatementFormValues>({
    resolver: zodResolver(statementFormSchema) as never,
    defaultValues: { accountId: asked ?? only ?? '', from: today, to: today, file: null },
  });
  const { control, getValues } = form;
  useUnsavedForm(control);
  // A file has no JSON form, so it goes beside the values.
  const action: FormAction = async (previous, formData) => {
    const file = getValues('file');
    if (file) formData.set('file', file);
    return await importStatement(previous, formData);
  };
  const state = useDraftForm(form, { action, labels: LABELS, contextOrganisationId });
  return (
    <DraftForm state={state} submitLabel="Import" cancelHref={STATEMENTS_PATH}>
      <DraftPicker
        control={control}
        name="accountId"
        label={LABELS.accountId}
        required
        options={accounts.options}
        help={withLimits('Its statement layout says how the file is read.', accounts, 'accounts')}
      />
      <DraftTextField control={control} name="from" label={LABELS.from} type="date" required />
      <DraftTextField
        control={control}
        name="to"
        label={LABELS.to}
        type="date"
        required
        help="It may overlap an earlier file: nothing is counted twice."
      />
      <FileField control={control} accept="" help={FILE_HELP} />
    </DraftForm>
  );
}
