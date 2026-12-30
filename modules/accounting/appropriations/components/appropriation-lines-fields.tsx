'use client';

import { useEffect, useState } from 'react';
import { useFieldArray, useWatch, type UseFormReturn } from 'react-hook-form';
import AddOutlined from '@mui/icons-material/AddOutlined';
import DeleteOutlined from '@mui/icons-material/DeleteOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { formatAmount, formatDecimal } from '@/lib/accounting/money';
import type { AppropriationLimits } from '../appropriation-contract';
import { formTotal, type AppropriationFormValues } from '../appropriation-form-schema';
import { MAX_TRANSFERS, type TransferAccount } from '../transfer-account';
import { ReserveAccountField } from './reserve-account-field';
import { TransferFields, TransferSummary } from './transfer-fields';

const TRUNCATED =
  "The chart has more accounts than this form can list, so only the first 500 by code are offered. If you can't find an account, check its code in the chart of accounts.";
const AMOUNT_INPUT = { htmlInput: { inputMode: 'decimal', autoComplete: 'off' } } as const;

/** What is set aside for members, at most one line each. */
const PURPOSES = [
  {
    purpose: 'dividend',
    title: 'Dividend',
    about:
      'Optional. Setting it aside pays nobody: the dividend itself is declared later, and never for more than this.',
    account: 'Dividend account',
    help: 'The equity account that holds it until the dividend is paid.',
    removing: 'Remove the dividend',
  },
  {
    purpose: 'depositInterest',
    title: 'Yearly interest on member deposits',
    about:
      'Optional. Only where your by-laws pay the interest from the surplus. It is declared later, and never for more than this.',
    account: 'Interest account',
    help: 'The equity account that holds it until the interest is posted.',
    removing: 'Remove the interest',
  },
] as const;

interface AppropriationLinesFieldsProps {
  form: UseFormReturn<AppropriationFormValues>;
  accounts: readonly TransferAccount[];
  truncated: boolean;
  /** Null when the reader can't see it. */
  currency: string | null;
  /** What a draft is measured against; null for a new one, whose surplus isn't known yet. */
  limits: AppropriationLimits | null;
  pending: boolean;
  headingLevel: 'h2' | 'h3';
}

/** Where the surplus goes: the statutory reserve, other reserves, and what is set aside for members. */
export function AppropriationLinesFields({
  form: { control, register, setFocus, setValue, trigger, formState },
  accounts,
  truncated,
  currency,
  limits,
  pending,
  headingLevel,
}: AppropriationLinesFieldsProps) {
  const { errors } = formState;
  const { fields, append, remove } = useFieldArray({ control, name: 'transfers' });
  const [
    statutoryReserveAmount,
    transfers,
    dividendAccountId,
    dividendAmount,
    depositInterestAccountId,
    depositInterestAmount,
  ] = useWatch({
    control,
    name: [
      'statutoryReserveAmount',
      'transfers',
      'dividendAccountId',
      'dividendAmount',
      'depositInterestAccountId',
      'depositInterestAmount',
    ],
  });
  const set = {
    dividendAccountId,
    dividendAmount,
    depositInterestAccountId,
    depositInterestAmount,
  };
  const total = formTotal({ statutoryReserveAmount, transfers, ...set });
  const atLimit = fields.length >= MAX_TRANSFERS;
  const money = (amount: string) =>
    currency === null ? formatDecimal(amount) : formatAmount(amount, currency);

  // One transfer is open at a time, so this step keeps to a few fields however many there are. One
  // that a check or a refusal is about opens by itself.
  const [opened, setOpened] = useState(-1);
  const wrong = (index: number) => Boolean(errors.transfers?.[index]);
  const firstWrong = transfers.findIndex((_transfer, index) => wrong(index));
  const current = firstWrong === -1 || wrong(opened) ? opened : firstWrong;
  useEffect(() => {
    if (current !== opened) setFocus(`transfers.${current}.accountId`);
  }, [current, opened, setFocus]);
  const leaveCurrent = async () => current === -1 || (await trigger(`transfers.${current}`));
  const removeAt = (index: number) => {
    remove(index);
    setOpened(index === current ? -1 : current > index ? current - 1 : current);
  };
  const heading = (id: string, text: string) => (
    <Typography id={id} component={headingLevel} variant="h5">
      {text}
    </Typography>
  );

  return (
    <>
      {truncated && <Alert severity="info">{TRUNCATED}</Alert>}
      <Box component="section" aria-labelledby="reserves-heading" sx={{ display: 'grid', gap: 4 }}>
        {heading('reserves-heading', 'Reserves')}
        <TextField
          label="Transfer to the statutory reserve"
          {...register('statutoryReserveAmount')}
          error={Boolean(errors.statutoryReserveAmount)}
          helperText={
            errors.statutoryReserveAmount?.message ??
            (!limits?.minimumReserve
              ? 'Your regulator sets a minimum, which is checked when you submit.'
              : `At least ${money(limits.minimumReserve)}, your regulator's minimum.`)
          }
          slotProps={AMOUNT_INPUT}
        />
        {fields.map((field, index) => {
          const onRemove = () => {
            removeAt(index);
          };
          const { accountId = '', amount = '' } = transfers[index] ?? {};
          return index === current ? (
            <TransferFields
              key={field.id}
              control={control}
              trigger={trigger}
              index={index}
              accounts={accounts}
              pending={pending}
              onRemove={onRemove}
            />
          ) : (
            <TransferSummary
              key={field.id}
              index={index}
              account={accounts.find(({ id }) => id === accountId)?.label ?? 'Account not found'}
              amount={money(amount)}
              pending={pending}
              onEdit={() => {
                void leaveCurrent().then((left) => {
                  if (left) setOpened(index);
                });
              }}
              onRemove={onRemove}
            />
          );
        })}
        {atLimit ? (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            An appropriation takes at most {MAX_TRANSFERS} transfers.
          </Typography>
        ) : (
          <Box>
            <Button
              variant="outlined"
              startIcon={<AddOutlined />}
              disabled={pending}
              onClick={() => {
                void leaveCurrent().then((left) => {
                  if (!left) return;
                  append(
                    { accountId: '', amount: '' },
                    { focusName: `transfers.${fields.length}.accountId` },
                  );
                  setOpened(fields.length);
                });
              }}
            >
              Add a transfer
            </Button>
          </Box>
        )}
      </Box>
      {PURPOSES.map(({ purpose, title, about, account, help, removing }) => {
        const [accountName, amountName] = [`${purpose}AccountId`, `${purpose}Amount`] as const;
        return (
          <Box
            key={purpose}
            component="section"
            aria-labelledby={`${purpose}-heading`}
            sx={{ display: 'grid', gap: 4 }}
          >
            <Box>
              {heading(`${purpose}-heading`, title)}
              <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
                {about}
              </Typography>
            </Box>
            <ReserveAccountField
              control={control}
              trigger={trigger}
              name={accountName}
              label={account}
              help={help}
              accounts={accounts}
            />
            <TextField
              label={`Most ${purpose === 'dividend' ? 'it' : 'the interest'} may pay`}
              {...register(amountName)}
              error={Boolean(errors[amountName])}
              helperText={errors[amountName]?.message}
              slotProps={AMOUNT_INPUT}
            />
            {(set[accountName] !== '' || set[amountName] !== '') && (
              <Box>
                <Button
                  size="small"
                  color="error"
                  startIcon={<DeleteOutlined />}
                  disabled={pending}
                  onClick={() => {
                    setValue(accountName, '', { shouldDirty: true });
                    setValue(amountName, '', { shouldDirty: true });
                  }}
                >
                  {removing}
                </Button>
              </Box>
            )}
          </Box>
        );
      })}
      <Typography role="status" sx={{ fontWeight: 600 }}>
        Total from retained earnings: {money(total)}
        {limits?.retainedEarnings && ` of ${money(limits.retainedEarnings)}`}
      </Typography>
    </>
  );
}
