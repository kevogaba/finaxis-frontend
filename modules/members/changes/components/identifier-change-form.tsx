'use client';

import { useEffect, useRef } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftPhoneField,
  DraftSelect,
  DraftTextField,
  onRecord,
} from '../../applications/components/draft-form-parts';
import { takesExpiry } from '../../applications/identity-schema';
import { identifierTypeLabel } from '../../record/member-record-rules';
import { withKept } from '../kept';
import { proposeIdentifier } from '../set-change-actions';
import {
  identifierChangeSchema,
  identifierRemovalSchema,
  type IdentifierChangeValues,
} from '../set-change-schemas';
import { SetChangeFrame, type SetChangeForm } from './set-change-frame';

interface IdentifierChangeFormProps extends Omit<SetChangeForm, 'entryId'> {
  /** What is changed or taken off; without it one of `types` is added. */
  type?: string;
  types?: readonly string[];
  mask?: string;
  /** `yyyy-mm-dd`, or `''`. */
  expiresOn?: string;
  removes?: boolean;
  country: string;
}

/** One identity number or contact of an admitted member: added, changed or taken off. */
export function IdentifierChangeForm({
  type,
  types = [],
  mask,
  expiresOn = '',
  removes = false,
  country,
  ...set
}: IdentifierChangeFormProps) {
  const form = useForm<IdentifierChangeValues>({
    resolver: zodResolver(
      withKept(
        removes
          ? (identifierRemovalSchema as typeof identifierChangeSchema)
          : identifierChangeSchema,
        set.kept,
        country,
      ),
    ),
    defaultValues: { type: type ?? '', value: '', expiresOn, kept: set.kept.map(() => '') },
  });
  const { control, setValue } = form;
  useUnsavedForm(control);
  const chosen = useWatch({ control, name: 'type' });
  const last = useRef(chosen);
  // A phone number is held in a form of its own, so another type starts empty.
  useEffect(() => {
    if (last.current === chosen) return;
    last.current = chosen;
    setValue('value', '');
    setValue('expiresOn', '');
  }, [chosen, setValue]);
  const what = identifierTypeLabel(chosen);
  const value = {
    control,
    name: 'value',
    label: chosen === '' ? 'Number or contact' : what,
    required: true,
    help: onRecord(mask, false),
  } as const;
  const dated = takesExpiry(chosen);
  return (
    <SetChangeFrame
      {...set}
      label={type ? `Change ${identifierTypeLabel(type)}` : 'Add number or contact'}
      form={form}
      action={proposeIdentifier}
      removes={removes ? what : undefined}
      tab={`/members/${set.draft.memberId}/identity`}
      country={country}
      steps={
        removes
          ? []
          : [
              {
                label: type ? what : 'Number or contact',
                helper: 'What the record will have',
                labels: {
                  ...(!type && { type: 'Type' }),
                  value: value.label,
                  ...(dated && { expiresOn: 'Expiry date' }),
                },
                content: (
                  <>
                    {!type && (
                      <DraftSelect
                        control={control}
                        name="type"
                        label="Type"
                        required
                        options={types.map((each) => ({
                          value: each,
                          label: identifierTypeLabel(each),
                        }))}
                      />
                    )}
                    {chosen === 'PHONE' ? (
                      <DraftPhoneField {...value} country={country} />
                    ) : (
                      <DraftTextField {...value} maxLength={254} />
                    )}
                    {dated && (
                      <DraftTextField
                        control={control}
                        name="expiresOn"
                        label="Expiry date"
                        type="date"
                      />
                    )}
                  </>
                ),
              },
            ]
      }
    />
  );
}
