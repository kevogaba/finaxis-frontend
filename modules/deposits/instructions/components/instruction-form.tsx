'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import {
  DraftWizard,
  type DraftStep,
} from '@/modules/members/applications/components/draft-wizard';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { SIGNERS_LABEL, SignersField } from '../../components/signers-field';
import { OWED, OWED_LABELS } from '../../transfers/transfer-rules';
import type { Signer } from '../../withdrawals/withdrawal-service';
import { createInstruction } from '../instruction-actions';
import { FREQUENCIES, INSTRUCTION_KINDS, type InstructionTarget } from '../instruction-contract';
import {
  FREQUENCY_LABELS,
  instructionsPath,
  KIND_LABELS,
  newInstructionPath,
  retriesText,
  TARGET_LABELS,
} from '../instruction-rules';
import {
  EMPTY_INSTRUCTION,
  IN_ORDER,
  instructionFormSchema,
  RETRIES,
  type InstructionLimits,
  type InstructionValues,
} from '../instruction-schemas';

interface InstructionFormProps {
  accountId: string;
  limits: InstructionLimits;
  /** Where the reader can have the money sent. */
  targets: readonly InstructionTarget[];
  /** The member's other accounts. */
  accounts: readonly { id: string; label: string }[];
  /** Who may sign for the member; nobody for an individual. */
  signers: readonly Signer[];
  contextOrganisationId: string;
}

const optionsOf = <T extends string>(values: readonly T[], labels: Record<T, string>) =>
  values.map((value) => ({ value, label: labels[value] }));

/** What the member wants moved from their savings again and again, and when. */
export function InstructionForm({
  accountId,
  limits,
  targets,
  accounts,
  signers,
  contextOrganisationId,
}: InstructionFormProps) {
  const schema = useMemo(() => instructionFormSchema(limits), [limits]);
  const form = useForm<InstructionValues>({
    resolver: zodResolver(schema),
    defaultValues: EMPTY_INSTRUCTION,
  });
  const { control } = form;
  useUnsavedForm(control);
  const [kind, target] = useWatch({ control, name: ['kind', 'target'] });
  const amount = `${kind === 'SWEEP_ABOVE' ? 'Amount that stays' : 'Amount'} (${limits.currencyCode})`;
  const signed = target === 'PAYOUT' && limits.requiredSignatories !== null;
  const what: DraftStep<InstructionValues> = {
    label: 'What to move',
    helper: 'How much, and where it goes',
    labels: {
      kind: 'How much',
      amount,
      target: 'To',
      ...(target === 'DEPOSIT_ACCOUNT' && { to: 'Account' }),
      ...(target === 'OBLIGATION' && { owed: 'What to pay' }),
      ...(signed && { signedBy: SIGNERS_LABEL }),
    },
    content: (
      <>
        <DraftSelect
          control={control}
          name="kind"
          label="How much"
          required
          options={optionsOf(INSTRUCTION_KINDS, KIND_LABELS)}
        />
        <DraftTextField
          control={control}
          name="amount"
          label={amount}
          required
          maxLength={24}
          help={
            kind === 'SWEEP_ABOVE'
              ? 'All that is above it moves each time.'
              : 'All of it moves, or nothing when the account holds less.'
          }
        />
        <DraftSelect
          control={control}
          name="target"
          label="To"
          required
          options={optionsOf(
            targets.filter((each) => each !== 'DEPOSIT_ACCOUNT' || accounts.length > 0),
            TARGET_LABELS,
          )}
        />
        {target === 'DEPOSIT_ACCOUNT' && (
          <DraftSelect
            control={control}
            name="to"
            label="Account"
            required
            options={accounts.map(({ id, label }) => ({ value: id, label }))}
          />
        )}
        {target === 'OBLIGATION' && (
          <DraftSelect
            control={control}
            name="owed"
            label="What to pay"
            required
            options={[
              { value: IN_ORDER, label: 'All they owe, in the order of the by-laws' },
              ...optionsOf(OWED, OWED_LABELS),
            ]}
          />
        )}
        {target === 'PAYOUT' && (
          <Alert severity="info" role="note">
            The member is paid the way they are usually paid: into their own bank or mobile money
            account, or in cash at the till.
          </Alert>
        )}
        {signed && (
          <SignersField
            control={control}
            name="signedBy"
            signers={signers}
            required={limits.requiredSignatories ?? 1}
          />
        )}
      </>
    ),
  };
  const when: DraftStep<InstructionValues> = {
    label: 'When',
    helper: 'How often, from when and until when',
    labels: {
      frequency: 'How often',
      startsOn: 'First day',
      endsOn: 'Last day',
      retries: 'If it can’t be done',
    },
    content: (
      <>
        <DraftSelect
          control={control}
          name="frequency"
          label="How often"
          required
          options={optionsOf(FREQUENCIES, FREQUENCY_LABELS)}
        />
        <DraftTextField
          control={control}
          name="startsOn"
          label="First day"
          type="date"
          required
          help="After today. The other days are counted from it."
        />
        <DraftTextField
          control={control}
          name="endsOn"
          label="Last day"
          type="date"
          help="Optional. Leave it blank to go on until it is ended."
        />
        <DraftSelect
          control={control}
          name="retries"
          label="If it can’t be done"
          required
          options={RETRIES.map((value) => ({ value, label: retriesText(Number(value)) }))}
          help="Such as when there isn’t enough money. After the last try the member gets a message."
        />
      </>
    ),
  };
  const state = useDraftForm(form, {
    action: createInstruction,
    labels: { ...what.labels, ...when.labels },
    sent: { accountId },
    contextOrganisationId,
  });
  return (
    <DraftWizard
      label="New standing instruction"
      form={form}
      state={state}
      steps={[what, when]}
      submitLabel="Save instruction"
      cancelHref={instructionsPath(accountId)}
      reloadHref={newInstructionPath(accountId)}
    />
  );
}
