'use client';

import { useMemo, useState, useTransition } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { shortId } from '@/lib/format';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { ACCOUNT_NUMBER_MAX } from '../../accounts/deposit-account-query';
import { accountPath } from '../../accounts/deposit-account-rules';
import { LastQuestion } from '../../components/last-question';
import { SIGNERS_LABEL, SignersField } from '../../components/signers-field';
import type { DepositFamily } from '../../families';
import { formatMoney } from '../../products/deposit-product-rules';
import type { Signer } from '../../withdrawals/withdrawal-service';
import { findSavingsAccount, moveMoney, type FoundAccount } from '../transfer-actions';
import { ANOTHER_MEMBER, movePath, type Destination } from '../transfer-rules';
import { moveMoneySchema, type MoveMoneyValues } from '../transfer-schemas';

interface MoveMoneyFormProps {
  /** The account the money leaves, as the question repeats it. */
  from: { id: string; label: string; memberId: string };
  currencyCode: string;
  most: string;
  destinations: readonly Destination[];
  /** Whether another member's savings are offered. */
  toOthers: boolean;
  /** Who may sign for the member, and how many must; `null` for an individual. */
  signers: readonly Signer[];
  requiredSignatories: number | null;
  contextOrganisationId: string;
}

/** Where the money goes, once it is known for certain. */
interface Target {
  id: string;
  family: DepositFamily;
  label: string;
  /** Whose it is, when it isn't the member's own. */
  owner: string | null;
}

/** Moves savings into another account of the member or, where the law allows it, of another one. */
export function MoveMoneyForm({
  from,
  currencyCode,
  most,
  destinations,
  toOthers,
  signers,
  requiredSignatories,
  contextOrganisationId,
}: MoveMoneyFormProps) {
  const schema = useMemo(
    () => moveMoneySchema({ most, currencyCode, requiredSignatories }),
    [most, currencyCode, requiredSignatories],
  );
  const [only] = destinations;
  const form = useForm<MoveMoneyValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      to: only && destinations.length === 1 && !toOthers ? only.id : '',
      ...{ number: '', amount: '', signedBy: [] },
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const [target, setTarget] = useState<Target | null>(null);
  const [asking, setAsking] = useState(false);
  const [finding, startFinding] = useTransition();
  const [to, amount] = useWatch({ control, name: ['to', 'amount'] });
  const another = to === ANOTHER_MEMBER;
  const chosen = destinations.find(({ id }) => id === to);
  const labels = {
    to: 'Move it to',
    ...(another && { number: 'Their account number' }),
    amount: `Amount (${currencyCode})`,
    ...(another && requiredSignatories !== null && { signedBy: SIGNERS_LABEL }),
  };
  const state = useDraftForm(form, {
    action: moveMoney,
    labels,
    sent: {
      accountId: from.id,
      toFamily: target?.family ?? '',
      toAccountId: target?.id ?? '',
    },
    contextOrganisationId,
  });

  const askAbout = (found: Target) => {
    setTarget(found);
    setAsking(true);
  };
  /** Names the account a number stands for, or says what is wrong with it. */
  const settle = (found: FoundAccount) => {
    const refuse = (message: string) => {
      form.setError('number', { type: 'lookup', message }, { shouldFocus: true });
    };
    if (found.kind === 'missing') {
      refuse('No savings account you can view has this number.');
    } else if (found.kind === 'unavailable') {
      refuse('The account couldn’t be looked up. Try again.');
    } else if (found.memberId === from.memberId) {
      refuse('This account is the member’s own. Choose it above.');
    } else {
      askAbout({
        id: found.id,
        family: 'savings',
        label: found.label,
        owner: found.member ?? `Member ${shortId(found.memberId)}`,
      });
    }
  };
  const ask = () => {
    void form.handleSubmit(({ number }) => {
      if (chosen) {
        askAbout({ ...chosen, owner: null });
        return;
      }
      startFinding(async () => {
        const found = await findSavingsAccount(number).catch((): FoundAccount => ({
          kind: 'unavailable',
        }));
        startFinding(() => {
          settle(found);
        });
      });
    }, state.save)();
  };

  return (
    <>
      <DraftForm
        state={{ ...state, save: ask, pending: state.pending || finding }}
        submitLabel="Move money"
        cancelHref={accountPath('savings', from.id)}
        reloadHref={movePath(from.id)}
      >
        <DraftSelect
          control={control}
          name="to"
          label={labels.to}
          required
          options={[
            ...destinations.map(({ id, label }) => ({ value: id, label })),
            ...(toOthers ? [{ value: ANOTHER_MEMBER, label: 'Another member’s savings' }] : []),
          ]}
        />
        {chosen?.family === 'bosa' && (
          <Alert severity="warning" role="note">
            Member deposits can’t be taken out again. They are paid back only when the member
            leaves.
          </Alert>
        )}
        {another && (
          <DraftTextField
            control={control}
            name="number"
            label={labels.number ?? ''}
            required
            maxLength={ACCOUNT_NUMBER_MAX}
            help="You see whose account it is before the money moves."
          />
        )}
        <DraftTextField
          control={control}
          name="amount"
          label={labels.amount}
          required
          maxLength={24}
          help={`No more than ${formatMoney(most, currencyCode)}.`}
        />
        {another && requiredSignatories !== null && (
          <SignersField
            control={control}
            name="signedBy"
            signers={signers}
            required={requiredSignatories}
          />
        )}
      </DraftForm>
      {target && (
        <LastQuestion
          open={asking}
          title={`Move ${asking ? formatMoney(amount.trim(), currencyCode) : 'the money'}?`}
          confirmLabel="Move it"
          onClose={() => {
            setAsking(false);
          }}
          onConfirm={() => {
            setAsking(false);
            state.save();
          }}
        >
          From {from.label} to {target.label}
          {target.owner === null ? '' : `, of ${target.owner}`}. It happens at once and can’t be
          undone.
        </LastQuestion>
      )}
    </>
  );
}
