'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import { useController, useForm, useWatch, type Control } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { isPositiveAmount } from '@/lib/accounting/money';
import { UserPicker } from '@/modules/administration/users/components/user-picker';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import type { OffsetKind } from '@/modules/shares/requests/request-contract';
import { OFFSET_KIND_LABELS } from '@/modules/shares/requests/request-rules';
import { ChoiceField } from '../../components/form-fields';
import { loanPath } from '../../loans/loan-rules';
import { formatMoney } from '../../products/loan-product-rules';
import { askOffset } from '../offset-actions';
import { mostFrom, type PayingAccount } from '../offset-rules';
import {
  OFFICERS_MAX,
  OFFSET_REASON_MAX,
  offsetFormSchema,
  payingOf,
  payingValue,
  type OffsetFormValues,
} from '../offset-schemas';

interface OffsetFormProps {
  loanId: string;
  currencyCode: string;
  accounts: readonly PayingAccount[];
  /** What clears the loan today. */
  clearance: string;
  /** Why shares can be used. Empty where none are offered. */
  grounds: readonly OffsetKind[];
  /** The business date, ISO. */
  today: string;
  contextOrganisationId: string;
}

const OFFICERS = 'Officers who decided on it';

/** The staff who decided that shares are used, found one at a time. */
function OfficersField({ control }: { control: Control<OffsetFormValues> }) {
  const { field, fieldState } = useController({ control, name: 'officers' });
  const chosen = field.value;
  return (
    <Stack spacing={2}>
      {chosen.length > 0 && (
        <Stack direction="row" useFlexGap spacing={2} sx={{ flexWrap: 'wrap' }}>
          {chosen.map(({ id, name }) => (
            <Chip
              key={id}
              label={name}
              onDelete={() => {
                field.onChange(chosen.filter((officer) => officer.id !== id));
              }}
            />
          ))}
        </Stack>
      )}
      <UserPicker
        // Empty again once somebody was added, for the next one.
        key={chosen.length}
        name="officer"
        label={chosen.length === 0 ? OFFICERS : 'Add another officer'}
        inputRef={field.ref}
        onChange={(user) => {
          if (user === null || chosen.some(({ id }) => id === user.id)) return;
          field.onChange([...chosen, { id: user.id, name: user.displayName }]);
        }}
        error={fieldState.error?.message}
        helperText={`Everybody of the committee or management who agreed, at most ${OFFICERS_MAX}.`}
      />
    </Stack>
  );
}

/** Asks that a member's own money pays their loan. A second person approves it. */
export function OffsetForm({
  loanId,
  currencyCode,
  accounts,
  clearance,
  grounds,
  today,
  contextOrganisationId,
}: OffsetFormProps) {
  const choices = useMemo(
    () =>
      accounts.map((account) => ({
        ...account,
        value: payingValue(account.payer, account.id),
        most: mostFrom(account.most, clearance),
        usable: account.most,
      })),
    [accounts, clearance],
  );
  const schema = useMemo(
    () =>
      offsetFormSchema(currencyCode, {
        most: Object.fromEntries(choices.map(({ value, most }) => [value, most])),
        today,
      }),
    [currencyCode, choices, today],
  );
  const [only, ...others] = choices;
  const [onlyGround, ...otherGrounds] = grounds;
  const form = useForm<OffsetFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      account: only !== undefined && others.length === 0 ? only.value : '',
      amount: '',
      noticeGivenOn: '',
      grounds: onlyGround !== undefined && otherGrounds.length === 0 ? onlyGround : '',
      officers: [],
      reason: '',
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const shares = payingOf(useWatch({ control, name: 'account' }))?.payer === 'shares';
  const labels = {
    account: 'Pay from',
    amount: `How much (${currencyCode})`,
    noticeGivenOn: 'The member was told on',
    ...(shares && { grounds: 'Why shares can be used', officers: OFFICERS }),
    reason: 'Why',
  };
  const state = useDraftForm(form, {
    action: askOffset,
    labels,
    sent: { loanId, currencyCode },
    contextOrganisationId,
  });
  const money = (amount: string) => formatMoney(amount, currencyCode);
  return (
    <DraftForm state={state} submitLabel="Ask for approval" cancelHref={loanPath(loanId)}>
      <ChoiceField
        control={control}
        name="account"
        label={labels.account}
        choices={choices.map(({ value, label, usable, pledged }) => ({
          value,
          label,
          help: isPositiveAmount(pledged)
            ? `${money(usable)} can be used, with the ${money(pledged)} kept for this loan.`
            : `${money(usable)} can be used.`,
        }))}
      />
      {shares && (
        <>
          <DraftSelect
            control={control}
            name="grounds"
            label="Why shares can be used"
            required
            options={grounds.map((value) => ({ value, label: OFFSET_KIND_LABELS[value] }))}
          />
          <OfficersField control={control} />
        </>
      )}
      <DraftTextField
        control={control}
        name="amount"
        label={labels.amount}
        required
        maxLength={24}
        help={`${money(clearance)} clears the loan today. What is due is paid first.`}
      />
      <DraftTextField
        control={control}
        name="noticeGivenOn"
        label={labels.noticeGivenOn}
        type="date"
        required
        help="The law gives the member some days before their money is used. They count from here."
      />
      <DraftTextField
        control={control}
        name="reason"
        label={labels.reason}
        required
        multiline
        maxLength={OFFSET_REASON_MAX}
        help="Whoever approves reads this. It is kept with the request."
      />
      <Alert severity="info">
        Nothing is taken now. A second person approves it, and only then the money leaves the
        account and pays the loan.
      </Alert>
    </DraftForm>
  );
}
