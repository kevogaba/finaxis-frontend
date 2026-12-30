'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { SelectOption } from '@/lib/countries';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { PAYOUT_NUMBER_MAX } from '../../payouts/payout-query';
import { RECEIPT_NUMBER_MAX } from '../../receipts/receipt-query';
import { settleDifference } from '../difference-actions';
import { JOURNAL_NUMBER_MAX, NOTE_MAX, settleSchema, type SettleValues } from '../difference-form';
import {
  ANSWER_HELP,
  answerLabel,
  differencePath,
  DIFFERENCES_PATH,
  type Answer,
} from '../difference-rules';

/** What a difference turned out to be. Only the answers that fit it are offered. */
export function SettleForm({
  differenceId,
  answers,
  direction,
  files,
  contextOrganisationId,
}: {
  differenceId: string;
  answers: readonly Answer[];
  /** Which way the money of the statement's line went. */
  direction?: 'IN' | 'OUT';
  files: readonly SelectOption[];
  contextOrganisationId: string;
}) {
  const [first] = answers;
  const form = useForm<SettleValues>({
    resolver: zodResolver(settleSchema),
    defaultValues: {
      answer: answers.length === 1 && first ? first : '',
      ...{ receiptNumber: '', payoutNumber: '', journalNumber: '', note: '' },
      fileId: files.length === 1 ? (files[0]?.value ?? '') : '',
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const chosen = useWatch({ control, name: 'answer' });
  const answer = answers.find((one) => one === chosen);
  const state = useDraftForm(form, {
    action: settleDifference,
    labels: {
      answer: 'What is it',
      ...(answer === 'RECEIPT' && { receiptNumber: 'Receipt number' }),
      ...(answer === 'PAYOUT' && { payoutNumber: 'Payout number' }),
      ...(answer === 'FILE' && { fileId: 'Payment file' }),
      ...(answer === 'JOURNAL' && { journalNumber: 'Journal number' }),
      note: 'Note',
    },
    sent: { differenceId },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Settle"
      cancelHref={DIFFERENCES_PATH}
      reloadHref={differencePath(differenceId)}
    >
      <DraftSelect
        control={control}
        name="answer"
        label="What is it"
        required
        options={answers.map((value) => ({ value, label: answerLabel(value, direction) }))}
        help={
          answer ? ANSWER_HELP[answer] : 'Only the answers that fit this difference are offered.'
        }
      />
      {answer === 'RECEIPT' && (
        <DraftTextField
          control={control}
          name="receiptNumber"
          label="Receipt number"
          required
          maxLength={RECEIPT_NUMBER_MAX}
        />
      )}
      {answer === 'PAYOUT' && (
        <DraftTextField
          control={control}
          name="payoutNumber"
          label="Payout number"
          required
          maxLength={PAYOUT_NUMBER_MAX}
        />
      )}
      {answer === 'FILE' && (
        <DraftSelect
          control={control}
          name="fileId"
          label="Payment file"
          required
          options={files}
        />
      )}
      {answer === 'JOURNAL' && (
        <DraftTextField
          control={control}
          name="journalNumber"
          label="Journal number"
          required
          maxLength={JOURNAL_NUMBER_MAX}
        />
      )}
      <DraftTextField
        control={control}
        name="note"
        label="Note"
        required
        multiline
        maxLength={NOTE_MAX}
        help="How you know this. It stays with the difference."
      />
    </DraftForm>
  );
}
