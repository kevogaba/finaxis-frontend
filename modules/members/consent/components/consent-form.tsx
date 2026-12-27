'use client';

import { useEffect, useRef } from 'react';
import Alert from '@mui/material/Alert';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '../../applications/components/draft-form-parts';
import { useDraftForm } from '../../applications/components/use-draft-form';
import { recordConsent } from '../consent-actions';
import {
  channelLabel,
  CONSENT_CHANNELS,
  CONSENT_METHODS,
  CONSENT_PURPOSES,
  endsConsent,
  methodLabel,
  purposeLabel,
  type ConsentStanding,
} from '../consent-rules';
import {
  consentFormSchema,
  EVERY_CHANNEL,
  WORDING_MAX,
  type ConsentFormValues,
} from '../consent-schema';

const options = (values: readonly string[], label: (value: string) => string) =>
  values.map((value) => ({ value, label: label(value) }));
const PURPOSE_OPTIONS = options(CONSENT_PURPOSES, purposeLabel);
const METHOD_OPTIONS = options(CONSENT_METHODS, methodLabel);
const CHANNEL_OPTIONS = [
  { value: EVERY_CHANNEL, label: channelLabel(null) },
  ...options(CONSENT_CHANNELS, channelLabel),
];
const ANSWER_OPTIONS = [
  { value: 'YES', label: 'They agreed' },
  { value: 'NO', label: 'They refused, or withdrew it' },
];

interface ConsentFormProps {
  memberId: string;
  /** What they agree to now, to say what a "no" ends. */
  standing: readonly ConsentStanding[];
  /** The version of the wording in use now, by what is asked, where the settings hold one. */
  wordings: Readonly<Record<string, string>>;
  contextOrganisationId: string;
}

/** One answer of a member's. It can't be changed afterwards, only followed by another. */
export function ConsentForm({
  memberId,
  standing,
  wordings,
  contextOrganisationId,
}: ConsentFormProps) {
  const form = useForm<ConsentFormValues>({
    resolver: zodResolver(consentFormSchema),
    defaultValues: {
      purpose: '',
      channel: EVERY_CHANNEL,
      answer: '',
      method: '',
      wording: '',
    },
  });
  const { control, getValues, setValue } = form;
  useUnsavedForm(control);
  const [purpose, channel, answer] = useWatch({ control, name: ['purpose', 'channel', 'answer'] });
  const inUse = wordings[purpose];
  // The version in use now, until somebody types the one on an older form. The form's own dirty flag
  // can't tell the two apart: it also marks a value filled in here.
  const filled = useRef('');
  useEffect(() => {
    if (getValues('wording') !== filled.current) return;
    filled.current = inUse ?? '';
    setValue('wording', filled.current);
  }, [inUse, getValues, setValue]);
  const marketing = purpose === 'MARKETING';
  const ends =
    answer === 'NO' &&
    endsConsent(standing, purpose, marketing && channel !== EVERY_CHANNEL ? channel : null);
  const state = useDraftForm(form, {
    action: recordConsent,
    labels: {
      purpose: 'Asked about',
      ...(marketing && { channel: 'Channel' }),
      answer: 'Answer',
      method: 'How they answered',
      wording: 'Version of the wording',
    },
    sent: { memberId },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Record answer"
      cancelHref={`/members/${memberId}/consents`}
    >
      <DraftSelect
        control={control}
        name="purpose"
        label="Asked about"
        required
        options={PURPOSE_OPTIONS}
      />
      {marketing && (
        <DraftSelect
          control={control}
          name="channel"
          label="Channel"
          required
          options={CHANNEL_OPTIONS}
        />
      )}
      <DraftSelect
        control={control}
        name="answer"
        label="Answer"
        required
        options={ANSWER_OPTIONS}
      />
      {ends && (
        <Alert severity="info" role="note">
          This ends a consent in force. It also opens a data request, so that somebody acts on it.
        </Alert>
      )}
      <DraftSelect
        control={control}
        name="method"
        label="How they answered"
        required
        options={METHOD_OPTIONS}
      />
      <DraftTextField
        control={control}
        name="wording"
        label="Version of the wording"
        required
        maxLength={WORDING_MAX}
        help={
          inUse === undefined
            ? 'The version printed on the form, or the one read to them, such as 2026-01.'
            : 'The version in use now. Change it if the form they signed has another.'
        }
      />
    </DraftForm>
  );
}
