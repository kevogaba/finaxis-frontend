'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { FormAction } from '@/lib/api/action-result';
import { SIGNERS_LABEL, SignersField } from '@/modules/deposits/components/signers-field';
import { FileField } from '@/modules/members/applications/components/document-form';
import { DraftForm } from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { DeclaredField } from '../../components/form-fields';
import { recordSigning } from '../agreement-actions';
import { offerPath } from '../agreement-rules';
import { signingFormSchema } from '../agreement-schemas';

type SigningValues = z.input<ReturnType<typeof signingFormSchema>>;

/** The signed agreement, and who signed it. */
export function SigningForm({
  applicationId,
  rowVersion,
  signers,
  required,
  contextOrganisationId,
}: {
  applicationId: string;
  rowVersion: number;
  signers: readonly { id: string; name: string }[];
  /** How many must sign for the member; `null` for an individual. */
  required: number | null;
  contextOrganisationId: string;
}) {
  const schema = useMemo(() => signingFormSchema(required), [required]);
  const form = useForm<SigningValues>({
    resolver: zodResolver(schema) as never,
    defaultValues: { file: null, signedBy: [], seen: false },
  });
  const { control, getValues } = form;
  useUnsavedForm(control);
  // A file has no JSON form, so it goes beside the values.
  const action: FormAction = async (previous, formData) => {
    const file = getValues('file');
    if (file) formData.set('file', file);
    return await recordSigning(previous, formData);
  };
  const state = useDraftForm(form, {
    action,
    labels: {
      file: 'File',
      ...(required !== null && { signedBy: SIGNERS_LABEL }),
      seen: 'Signature checked',
    },
    sent: { applicationId, rowVersion: String(rowVersion) },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Save as agreed"
      cancelHref={offerPath(applicationId)}
      reloadHref={offerPath(applicationId)}
      reloadLabel="See where it is"
    >
      <FileField control={control} />
      {required !== null && (
        <SignersField control={control} name="signedBy" signers={signers} required={required} />
      )}
      <DeclaredField
        control={control}
        name="seen"
        label="I saw the member sign, or checked the signature against the one we hold."
      />
    </DraftForm>
  );
}
