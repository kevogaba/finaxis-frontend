'use client';

import { useEffect } from 'react';
import Alert from '@mui/material/Alert';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { FormAction } from '@/lib/api/action-result';
import type { SelectOption } from '@/lib/countries';
import { formatInstant } from '@/lib/format';
import { FileField } from '../../applications/components/document-form';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '../../applications/components/draft-form-parts';
import { useDraftForm } from '../../applications/components/use-draft-form';
import { documentExpires, documentLabel, replacesDocument } from '../../record/documents-rules';
import { addChangeFile } from '../change-file-actions';
import { changeFileFormSchema, type ChangeFileValues } from '../change-file-schema';
import { replaceable, type HeldDocument } from '../change-files';

interface ChangeFileFormProps {
  memberId: string;
  /** The change to add to, at the version the page showed; without it, one is proposed. */
  change?: { id: string };
  rowVersion: number;
  options: readonly SelectOption[];
  /** What the member has on record. */
  held: readonly HeldDocument[];
  timeZone: string;
  backHref: string;
  contextOrganisationId: string;
}

/** One file for a change: what it is, the file, its last day, and what it takes the place of. */
export function ChangeFileForm({
  memberId,
  change,
  rowVersion,
  options,
  held,
  timeZone,
  backHref,
  contextOrganisationId,
}: ChangeFileFormProps) {
  const form = useForm<ChangeFileValues>({
    resolver: zodResolver(changeFileFormSchema) as never,
    defaultValues: { documentType: '', expiresOn: '', replaces: '', file: null },
  });
  const { control, getValues, setValue } = form;
  useUnsavedForm(control);
  const type = useWatch({ control, name: 'documentType' });
  const dated = documentExpires(type);
  // A document takes the place of one of its own type only.
  useEffect(() => {
    setValue('replaces', '');
  }, [setValue, type]);
  const old = replaceable(type, held, (iso) => formatInstant(iso, timeZone).date);
  // A file has no JSON form, so it goes beside the values.
  const action: FormAction = async (previous, formData) => {
    const file = getValues('file');
    if (file) formData.set('file', file);
    return await addChangeFile(previous, formData);
  };
  const state = useDraftForm(form, {
    action,
    labels: {
      documentType: 'Document',
      file: 'File',
      expiresOn: 'Valid until',
      replaces: 'Takes the place of',
    },
    draft: { memberId, rowVersion, proposes: change === undefined },
    sent: change && { changeId: change.id },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Add document"
      cancelHref={backHref}
      reloadHref={backHref}
      reloadLabel="Go back"
    >
      <DraftSelect
        control={control}
        name="documentType"
        label="Document"
        required
        options={[...options]}
        help="What the file shows."
      />
      {replacesDocument(type) && held.some((document) => document.type === type) && (
        <Alert severity="info" role="note">
          {`Once approved, this takes the place of the ${documentLabel(type).toLowerCase()} on record.`}
        </Alert>
      )}
      <FileField control={control} />
      {dated && (
        <DraftTextField
          control={control}
          name="expiresOn"
          label="Valid until"
          type="date"
          help="Optional. The last day the document is valid."
        />
      )}
      {old.length > 0 && (
        <DraftSelect
          control={control}
          name="replaces"
          label="Takes the place of"
          options={old}
          emptyLabel="Nothing"
          help="Optional. The one on record is kept unless you choose it."
        />
      )}
    </DraftForm>
  );
}
