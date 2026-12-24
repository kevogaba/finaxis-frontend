'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { saveIdentity } from '../application-actions';
import { identityFormSchema, type IdentityFormValues } from '../identity-schema';
import { DraftFieldset, DraftForm, DraftTextField } from './draft-form-parts';
import { useDraftForm, type DraftRef } from './use-draft-form';

const LABELS: Record<keyof IdentityFormValues, string> = {
  nationalId: 'National ID',
  nationalIdExpiresOn: 'National ID expiry date',
  passport: 'Passport',
  passportExpiresOn: 'Passport expiry date',
  taxId: 'Tax number',
  phone: 'Phone',
  email: 'Email',
};

interface IdentityFormProps {
  draft: DraftRef;
  defaults: IdentityFormValues;
  contextOrganisationId?: string;
}

export function IdentityForm({ draft, defaults, contextOrganisationId }: IdentityFormProps) {
  const form = useForm<IdentityFormValues>({
    resolver: zodResolver(identityFormSchema),
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: saveIdentity,
    labels: LABELS,
    draft,
    contextOrganisationId,
  });
  const field = (name: keyof IdentityFormValues) => ({ control, name, label: LABELS[name] });

  return (
    <DraftForm
      state={state}
      submitLabel="Save changes"
      cancelHref={`/members/${draft.memberId}`}
      reloadHref={`/members/${draft.memberId}/edit/identity`}
    >
      <DraftFieldset title="Identity numbers">
        <DraftTextField {...field('nationalId')} maxLength={254} />
        <DraftTextField {...field('nationalIdExpiresOn')} type="date" />
        <DraftTextField {...field('passport')} maxLength={254} />
        <DraftTextField {...field('passportExpiresOn')} type="date" />
        <DraftTextField {...field('taxId')} maxLength={254} />
      </DraftFieldset>
      <DraftFieldset title="Contacts">
        <DraftTextField
          {...field('phone')}
          maxLength={254}
          help="Optional. Start with + and the country code if it is from another country."
        />
        <DraftTextField {...field('email')} maxLength={254} />
      </DraftFieldset>
    </DraftForm>
  );
}
