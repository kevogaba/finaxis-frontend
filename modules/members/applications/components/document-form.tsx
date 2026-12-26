'use client';

import Alert from '@mui/material/Alert';
import TextField from '@mui/material/TextField';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  useController,
  useForm,
  useWatch,
  type Control,
  type FieldValues,
  type Path,
} from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { FormAction } from '@/lib/api/action-result';
import type { SelectOption } from '@/lib/countries';
import { documentExpires, documentLabel, replacesDocument } from '../../record/documents-rules';
import { addDocument, saveDocumentDetails } from '../application-actions';
import {
  DOCUMENT_FILE_TYPES,
  documentDetailsSchema,
  documentFormSchema,
  type DocumentDetailsValues,
  type DocumentFormValues,
} from '../documents-schema';
import { DraftForm, DraftSelect, DraftTextField } from './draft-form-parts';
import { useDraftForm, type DraftRef } from './use-draft-form';

const waysOut = ({ memberId }: DraftRef) => {
  const tab = `/members/${memberId}/documents`;
  return { cancelHref: tab, reloadHref: tab, reloadLabel: 'See what is recorded' };
};

const FILE_HELP = 'A JPEG or PNG image, or a PDF, of at most 5 MB.';

/** The one file of a form whose values hold it as `file`. */
export function FileField<V extends FieldValues & { file: File | null }>({
  control,
  accept = DOCUMENT_FILE_TYPES.join(','),
  help = FILE_HELP,
}: {
  control: Control<V>;
  accept?: string;
  help?: string;
}) {
  const { field, fieldState } = useController({ control, name: 'file' as Path<V> });
  return (
    <TextField
      type="file"
      label="File"
      required
      name="file"
      inputRef={field.ref}
      onBlur={field.onBlur}
      // The browser keeps the choice: a page can't set what a file field holds.
      onChange={(event) => {
        field.onChange((event.target as HTMLInputElement).files?.[0] ?? null);
      }}
      error={Boolean(fieldState.error)}
      helperText={fieldState.error?.message ?? help}
      slotProps={{ htmlInput: { accept } }}
    />
  );
}

const TYPE_HELP: Partial<Record<string, string>> = {
  PROOF_OF_PAYMENT: 'You can enter the payment reference once the file is saved.',
  ADMISSION_PERMISSION:
    'What allows this group or company to join, such as a general meeting resolution or the Registrar’s written permission.',
};

interface DocumentFormProps {
  draft: DraftRef;
  options: readonly SelectOption[];
  /** The types there is one of already. */
  recorded: readonly string[];
  contextOrganisationId: string;
}

/** One new document: what it is, its file, and its last day where it has one. */
export function DocumentForm({
  draft,
  options,
  recorded,
  contextOrganisationId,
}: DocumentFormProps) {
  const form = useForm<DocumentFormValues>({
    resolver: zodResolver(documentFormSchema) as never,
    defaultValues: { documentType: '', expiresOn: '', file: null },
  });
  const { control, getValues } = form;
  useUnsavedForm(control);
  const type = useWatch({ control, name: 'documentType' });
  const dated = documentExpires(type);
  // A file has no JSON form, so it goes beside the values.
  const action: FormAction = async (previous, formData) => {
    const file = getValues('file');
    if (file) formData.set('file', file);
    return await addDocument(previous, formData);
  };
  const state = useDraftForm(form, {
    action,
    labels: { documentType: 'Document', file: 'File', ...(dated && { expiresOn: 'Valid until' }) },
    draft,
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Add document" {...waysOut(draft)}>
      <DraftSelect
        control={control}
        name="documentType"
        label="Document"
        required
        options={[...options]}
        help={TYPE_HELP[type] ?? 'What the file shows.'}
      />
      {replacesDocument(type) && recorded.includes(type) && (
        <Alert severity="warning">
          {`This takes the place of the ${documentLabel(type).toLowerCase()} on record, which is destroyed for good.`}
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
    </DraftForm>
  );
}

/** What a recorded document has beside its file. */
export function DocumentDetailsForm({
  draft,
  documentId,
  type,
  defaults,
  contextOrganisationId,
}: {
  draft: DraftRef;
  documentId: string;
  type: string;
  defaults: DocumentDetailsValues;
  contextOrganisationId: string;
}) {
  const form = useForm<DocumentDetailsValues>({
    resolver: zodResolver(documentDetailsSchema),
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const dated = documentExpires(type) || defaults.expiresOn !== '';
  const paid = type === 'PROOF_OF_PAYMENT';
  const state = useDraftForm(form, {
    action: saveDocumentDetails,
    labels: {
      ...(paid && { paymentReference: 'Payment reference' }),
      ...(dated && { expiresOn: 'Valid until' }),
    },
    draft,
    sent: { documentId },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Save changes" {...waysOut(draft)}>
      {paid && (
        <DraftTextField
          control={control}
          name="paymentReference"
          label="Payment reference"
          maxLength={100}
          help="Optional. The receipt or transaction number of the payment."
        />
      )}
      {dated && (
        <DraftTextField
          control={control}
          name="expiresOn"
          label="Valid until"
          type="date"
          help="Optional. The last day the document is valid."
        />
      )}
    </DraftForm>
  );
}
