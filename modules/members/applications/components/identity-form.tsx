'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { saveIdentity } from '../application-actions';
import { identityFieldsFor, identityFormSchema, type IdentityFormValues } from '../identity-schema';
import { DraftFieldset, DraftForm, DraftPhoneField, DraftTextField } from './draft-form-parts';
import { useDraftForm, type DraftRef } from './use-draft-form';

const LABELS: Record<keyof IdentityFormValues, string> = {
  registrationNumber: 'Registration number',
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
  /** Which numbers and contacts the platform lets this member hold. */
  memberType: string;
  /** The institution's country, or `''`. */
  country: string;
  contextOrganisationId?: string;
}

export function IdentityForm({
  draft,
  defaults,
  memberType,
  country,
  contextOrganisationId,
}: IdentityFormProps) {
  const form = useForm<IdentityFormValues>({
    resolver: zodResolver(identityFormSchema),
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const shown = identityFieldsFor(memberType);
  const state = useDraftForm(form, {
    action: saveIdentity,
    labels: Object.fromEntries(shown.map((name) => [name, LABELS[name]])),
    draft,
    contextOrganisationId,
  });
  const numbers = shown.filter((name) => name !== 'phone' && name !== 'email');
  const field = (name: keyof IdentityFormValues) => ({ control, name, label: LABELS[name] });

  return (
    <DraftForm
      state={state}
      submitLabel="Save changes"
      cancelHref={`/members/${draft.memberId}`}
      reloadHref={`/members/${draft.memberId}/edit/identity`}
    >
      {numbers.length > 0 && (
        <DraftFieldset title="Identity numbers">
          {numbers.map((name) => (
            <DraftTextField
              key={name}
              {...field(name)}
              {...(name.endsWith('ExpiresOn') ? { type: 'date' } : { maxLength: 254 })}
            />
          ))}
        </DraftFieldset>
      )}
      <DraftFieldset title="Contacts">
        {shown.includes('phone') && <DraftPhoneField {...field('phone')} country={country} />}
        <DraftTextField {...field('email')} maxLength={254} />
      </DraftFieldset>
    </DraftForm>
  );
}
