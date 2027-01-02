'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { FormAction } from '@/lib/api/action-result';
import { FileField } from '@/modules/members/applications/components/document-form';
import { DraftForm, DraftSelect } from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { documentFile } from '@/modules/members/applications/documents-schema';
import { addPaper } from '../application-actions';
import { papersPath } from '../application-rules';
import { paperUploadSchema } from '../application-schemas';

const paperFormSchema = paperUploadSchema.extend({ file: documentFile });
type PaperFormValues = z.input<typeof paperFormSchema>;

/** One new paper: what it is and its file. */
export function PaperForm({
  applicationId,
  rowVersion,
  options,
  type,
  contextOrganisationId,
}: {
  applicationId: string;
  rowVersion: number;
  options: readonly { value: string; label: string }[];
  /** Chosen already, where the link that led here says. */
  type: string;
  contextOrganisationId: string;
}) {
  const form = useForm<PaperFormValues>({
    resolver: zodResolver(paperFormSchema) as never,
    defaultValues: { type, file: null },
  });
  const { control, getValues } = form;
  useUnsavedForm(control);
  // A file has no JSON form, so it goes beside the values.
  const action: FormAction = async (previous, formData) => {
    const file = getValues('file');
    if (file) formData.set('file', file);
    return await addPaper(previous, formData);
  };
  const state = useDraftForm(form, {
    action,
    labels: { type: 'Paper', file: 'File' },
    sent: { applicationId, rowVersion: String(rowVersion) },
    contextOrganisationId,
  });
  const papers = papersPath(applicationId);
  return (
    <DraftForm
      state={state}
      submitLabel="Add paper"
      cancelHref={papers}
      reloadHref={papers}
      reloadLabel="See what is there"
    >
      <DraftSelect
        control={control}
        name="type"
        label="Paper"
        required
        options={options}
        help="What the file shows."
      />
      <FileField control={control} />
    </DraftForm>
  );
}
