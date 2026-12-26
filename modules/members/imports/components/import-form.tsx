'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { FormAction } from '@/lib/api/action-result';
import { FileField } from '../../applications/components/document-form';
import { DraftForm } from '../../applications/components/draft-form-parts';
import { useDraftForm } from '../../applications/components/use-draft-form';
import { uploadImport } from '../import-actions';
import { IMPORTS_PATH } from '../import-query';
import { importFormSchema, type ImportFormValues } from '../import-schema';

/** The file, which is all an import needs. */
export function ImportForm({ contextOrganisationId }: { contextOrganisationId: string }) {
  const form = useForm<ImportFormValues>({
    resolver: zodResolver(importFormSchema) as never,
    defaultValues: { file: null },
  });
  const { control, getValues } = form;
  useUnsavedForm(control);
  // A file has no JSON form, so it goes beside the values.
  const action: FormAction = async (previous, formData) => {
    const file = getValues('file');
    if (file) formData.set('file', file);
    return await uploadImport(previous, formData);
  };
  const state = useDraftForm(form, { action, labels: { file: 'File' }, contextOrganisationId });
  return (
    <DraftForm state={state} submitLabel="Upload and check" cancelHref={IMPORTS_PATH}>
      <FileField
        control={control}
        accept=".csv,text/csv"
        help="CSV in UTF-8, at most 5 MB and 2,000 members."
      />
    </DraftForm>
  );
}
