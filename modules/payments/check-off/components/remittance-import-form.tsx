'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { FormAction } from '@/lib/api/action-result';
import { FileField } from '@/modules/members/applications/components/document-form';
import { DraftForm, DraftPicker } from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { withLimits } from '../../accounts/components/settings-fields';
import type { Choices } from '../../accounts/settlement-account-service';
import { FILE_HELP } from '../../statements/statement-form';
import { cyclePath } from '../cycle-rules';
import { importRemittance } from '../remittance-actions';
import { importFormSchema, type ImportFormValues } from '../remittance-form';

const LABELS = { layoutId: 'Layout of their file', file: 'File' } as const;

/** The file an employer sent of what it deducted. */
export function RemittanceImportForm({
  cycleId,
  layouts,
  contextOrganisationId,
}: {
  cycleId: string;
  layouts: Choices;
  contextOrganisationId: string;
}) {
  const only = layouts.options.length === 1 ? layouts.options[0]?.value : undefined;
  const form = useForm<ImportFormValues>({
    resolver: zodResolver(importFormSchema) as never,
    defaultValues: { layoutId: only ?? '', file: null },
  });
  const { control, getValues } = form;
  useUnsavedForm(control);
  // A file has no JSON form, so it goes beside the values.
  const action: FormAction = async (previous, formData) => {
    const file = getValues('file');
    if (file) formData.set('file', file);
    return await importRemittance(previous, formData);
  };
  const state = useDraftForm(form, {
    action,
    labels: LABELS,
    sent: { cycleId },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Import" cancelHref={cyclePath(cycleId)}>
      <DraftPicker
        control={control}
        name="layoutId"
        label={LABELS.layoutId}
        required
        options={layouts.options}
        help={withLimits('It says how the file is read.', layouts, 'layouts')}
      />
      <FileField control={control} accept="" help={FILE_HELP} />
    </DraftForm>
  );
}
