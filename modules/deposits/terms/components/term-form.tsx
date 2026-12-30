'use client';

import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { isPositiveAmount } from '@/lib/accounting/money';
import { toWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate } from '@/lib/format';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { accountPath } from '../../accounts/deposit-account-rules';
import { LastQuestion } from '../../components/last-question';
import { SIGNERS_LABEL, SignersField } from '../../components/signers-field';
import type { SavingsRules } from '../../products/deposit-product-contract';
import { formatMoney } from '../../products/deposit-product-rules';
import type { Signer } from '../../withdrawals/withdrawal-service';
import { saveTerm } from '../term-actions';
import { TERM_INSTRUCTIONS, type TermInstruction } from '../term-contract';
import {
  daysText,
  INSTRUCTION_LABELS,
  monthsAfter,
  monthsText,
  placeTermPath,
  rateFor,
  rateText,
  termEndPath,
} from '../term-rules';
import {
  asksForEnd,
  EMPTY_TERM,
  principalOf,
  termFormSchema,
  type TermLimits,
  type TermValues,
} from '../term-schemas';

interface TermFormProps {
  account: { id: string; accountNumber: string };
  limits: Omit<TermLimits, 'sources'> & {
    sources: readonly { id: string; label: string; free: string }[];
  };
  /** The member's accounts the money can move to at the end. */
  targets: readonly { id: string; label: string }[];
  /** Who may sign for the member; nobody for an individual. */
  signers: readonly Signer[];
  /** What a running term does at its end now. */
  now?: { instruction: TermInstruction | null; to: string | null };
  /** The product's rates, where the reader may see them. */
  rates: (Pick<SavingsRules, 'rateTiers' | 'tierMethod'> & { minimum: string }) | null;
  /** The notice of a call deposit. */
  noticeDays: number | null;
  /** ISO. */
  today: string;
  contextOrganisationId: string;
}

const SUBMIT = { place: 'Place it', change: 'Save', call: 'Ask for the money back' } as const;
const day = (iso: string) => formatBusinessDate(toWireDate(iso), 'short');

/** Places a fixed or call deposit, or says what happens to the money when it ends. */
export function TermForm({
  account,
  limits,
  targets,
  signers,
  now,
  rates,
  noticeDays,
  today,
  contextOrganisationId,
}: TermFormProps) {
  const { mode, fixed, currencyCode, months: range, sources, requiredSignatories } = limits;
  const schema = useMemo(() => termFormSchema(limits), [limits]);
  const form = useForm<TermValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...EMPTY_TERM,
      months:
        range && range.min === range.max && mode === 'place' && fixed ? String(range.min) : '',
      instruction: now?.instruction ?? '',
      to: now?.to ?? '',
    },
  });
  const { control, setValue } = form;
  useUnsavedForm(control);
  const [asking, setAsking] = useState(false);
  const [from, amount, months, instruction] = useWatch({
    control,
    name: ['from', 'amount', 'months', 'instruction'],
  });
  const source = sources.find(({ id }) => id === from);
  const asksEnd = asksForEnd(limits);
  const placing = mode === 'place';
  const labels = {
    ...(placing && sources.length > 0 && { from: 'Move the money from' }),
    ...(source && { amount: `Amount (${currencyCode})` }),
    ...(placing && fixed && { months: 'For how many months' }),
    ...(asksEnd && { instruction: mode === 'call' ? 'Then' : 'At the end' }),
    ...(instruction === 'TRANSFER' && { to: 'Move it to' }),
    ...(instruction === 'PAY_OUT' && requiredSignatories !== null && { signedBy: SIGNERS_LABEL }),
  };
  const state = useDraftForm(form, {
    action: saveTerm,
    labels,
    sent: { accountId: account.id, mode },
    contextOrganisationId,
  });

  const principal = principalOf(limits.balance, { from, amount });
  const term = /^\d{1,4}$/.test(months) && Number(months) > 0 ? Number(months) : null;
  const endsOn = fixed && term !== null ? day(monthsAfter(today, term)) : null;
  const rate = rates && rateText(rateFor(principal, rates, rates.minimum));
  const outcome = [
    formatMoney(principal, currencyCode),
    ...(rate === null ? [] : [`at ${rate}`]),
    ...(endsOn === null ? [] : [`until ${endsOn}`]),
  ].join(', ');
  const choices = TERM_INSTRUCTIONS.filter(
    (each) =>
      (fixed || each === 'TRANSFER' || each === 'PAY_OUT') &&
      (each !== 'TRANSFER' || targets.length > 0),
  );
  const readyOn = noticeDays === null ? null : `in ${daysText(noticeDays)}`;
  const ask = () => {
    void form.handleSubmit(() => {
      setAsking(true);
    }, state.save)();
  };

  return (
    <>
      <DraftForm
        // Changing what happens at the end can be changed again, so it asks nothing more.
        state={mode === 'change' ? state : { ...state, save: ask }}
        submitLabel={SUBMIT[mode]}
        cancelHref={accountPath('savings', account.id)}
        reloadHref={placing ? placeTermPath(account.id) : termEndPath(account.id)}
      >
        {labels.from !== undefined && (
          <DraftSelect
            control={control}
            name="from"
            label={labels.from}
            required={!isPositiveAmount(limits.balance)}
            emptyLabel="The money is already in this account"
            options={sources.map(({ id, label, free }) => ({
              value: id,
              label: `${label} (${formatMoney(free, currencyCode)} free)`,
            }))}
            onChosen={(value) => {
              if (value === '') setValue('amount', '');
            }}
          />
        )}
        {source && (
          <DraftTextField
            control={control}
            name="amount"
            label={labels.amount ?? ''}
            required
            maxLength={24}
            help={`No more than ${formatMoney(source.free, currencyCode)}. The account may have to keep some of it.`}
          />
        )}
        {labels.months !== undefined && (
          <DraftTextField
            control={control}
            name="months"
            label={labels.months}
            required
            maxLength={4}
            help={
              range === null
                ? 'As many as the product allows.'
                : range.min === range.max
                  ? `This product runs for ${monthsText(range.min)}.`
                  : `${String(range.min)} to ${monthsText(range.max)} for this product.`
            }
          />
        )}
        {asksEnd && (
          <DraftSelect
            control={control}
            name="instruction"
            label={labels.instruction ?? ''}
            required
            options={choices.map((value) => ({ value, label: INSTRUCTION_LABELS[value] }))}
          />
        )}
        {instruction === 'TRANSFER' && (
          <DraftSelect
            control={control}
            name="to"
            label={labels.to ?? ''}
            required
            options={targets.map(({ id, label }) => ({ value: id, label }))}
          />
        )}
        {instruction === 'PAY_OUT' && (
          <Alert severity="info" role="note">
            The member is paid the way they are usually paid: into their own bank or mobile money
            account, or in cash at the till.
          </Alert>
        )}
        {instruction === 'PAY_OUT' && requiredSignatories !== null && (
          <SignersField
            control={control}
            name="signedBy"
            signers={signers}
            required={requiredSignatories}
          />
        )}
        {placing && isPositiveAmount(principal) && (
          <Alert severity="info" role="note">
            This places {outcome}.
          </Alert>
        )}
      </DraftForm>
      <LastQuestion
        open={asking}
        title={
          placing ? `Place ${formatMoney(principal, currencyCode)}?` : 'Ask for the money back?'
        }
        confirmLabel={placing ? 'Place it' : 'Ask for it'}
        onClose={() => {
          setAsking(false);
        }}
        onConfirm={() => {
          setAsking(false);
          state.save();
        }}
      >
        {placing
          ? `In ${account.accountNumber}${rate === null ? '' : `, at ${rate}`}. No money goes in or out ${
              endsOn === null
                ? 'until the member asks for it back and the notice is over'
                : `until ${endsOn}`
            }. Ending it early can cost part of the interest.`
          : `The money of ${account.accountNumber} is ready ${readyOn ?? 'after the notice'}. This can’t be taken back.`}
      </LastQuestion>
    </>
  );
}
