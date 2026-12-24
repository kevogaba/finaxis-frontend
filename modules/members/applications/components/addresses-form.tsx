'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type Control } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { SelectOption } from '@/lib/countries';
import { saveAddresses } from '../application-actions';
import {
  ADDRESS_TITLES,
  addressesFormSchema,
  type AddressesFormValues,
  type AddressFormValues,
  type AddressKind,
} from '../application-schemas';
import { DraftForm, DraftPicker, DraftTextField } from './draft-form-parts';
import { DraftWizard } from './draft-wizard';
import { useDraftForm, type DraftRef } from './use-draft-form';

const PARTS: readonly { part: keyof AddressFormValues; label: string; maxLength?: number }[] = [
  { part: 'line1', label: 'Line 1', maxLength: 200 },
  { part: 'line2', label: 'Line 2', maxLength: 200 },
  { part: 'locality', label: 'Town or locality', maxLength: 100 },
  { part: 'region', label: 'Region or county', maxLength: 100 },
  { part: 'postalCode', label: 'Postal code', maxLength: 20 },
];

type AddressPath = `${AddressKind}.${keyof AddressFormValues}`;

const labelsOf = (kind: AddressKind): Partial<Record<AddressPath, string>> =>
  Object.fromEntries(
    [...PARTS, { part: 'countryCode', label: 'Country' }].map(({ part, label }) => [
      `${kind}.${part}`,
      label,
    ]),
  );

function AddressFields({
  control,
  kind,
  countries,
  blankHelp,
}: {
  control: Control<AddressesFormValues>;
  kind: AddressKind;
  countries: readonly SelectOption[];
  /** What leaving the address blank does. */
  blankHelp: string;
}) {
  return (
    <>
      {PARTS.map(({ part, label, maxLength }) => (
        <DraftTextField
          key={part}
          control={control}
          name={`${kind}.${part}`}
          label={label}
          maxLength={maxLength}
          help={part === 'line1' ? blankHelp : undefined}
        />
      ))}
      <DraftPicker
        control={control}
        name={`${kind}.countryCode`}
        label="Country"
        options={countries}
        help="Kept only with an address."
      />
    </>
  );
}

interface AddressesFormProps {
  draft: DraftRef;
  /** Both addresses, whichever is shown: they are saved together. */
  defaults: AddressesFormValues;
  /** The one address to edit; both, in steps, without it. */
  only?: AddressKind;
  countries: readonly SelectOption[];
  contextOrganisationId?: string;
}

export function AddressesForm({
  draft,
  defaults,
  only,
  countries,
  contextOrganisationId,
}: AddressesFormProps) {
  const form = useForm<AddressesFormValues>({
    resolver: zodResolver(addressesFormSchema),
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: saveAddresses,
    labels: only ? labelsOf(only) : { ...labelsOf('physical'), ...labelsOf('postal') },
    draft,
    contextOrganisationId,
  });
  const record = `/members/${draft.memberId}`;
  const cancelHref = `${record}/addresses`;

  if (only) {
    return (
      <DraftForm
        state={state}
        submitLabel="Save changes"
        cancelHref={cancelHref}
        reloadHref={`${record}/edit/addresses/${only}`}
      >
        <AddressFields
          control={control}
          kind={only}
          countries={countries}
          blankHelp={
            defaults[only].line1 === ''
              ? 'Leave the address blank if they have none.'
              : 'To remove this address, clear every line of it.'
          }
        />
      </DraftForm>
    );
  }
  const step = (kind: AddressKind, helper: string) => ({
    label: ADDRESS_TITLES[kind],
    helper,
    labels: labelsOf(kind),
    content: (
      <AddressFields
        control={control}
        kind={kind}
        countries={countries}
        blankHelp="Leave the address blank if they have none."
      />
    ),
  });
  return (
    <DraftWizard
      label="Add addresses"
      form={form}
      state={state}
      steps={[step('physical', 'Where they live'), step('postal', 'Where their post goes')]}
      submitLabel="Save addresses"
      cancelHref={cancelHref}
      reloadHref={`${record}/edit/addresses`}
    />
  );
}
