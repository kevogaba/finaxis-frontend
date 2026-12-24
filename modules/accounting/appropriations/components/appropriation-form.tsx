'use client';

import { startTransition, useActionState, useEffect, useMemo, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import AddOutlined from '@mui/icons-material/AddOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { formatAmount, formatDecimal } from '@/lib/accounting/money';
import { amendAppropriationAction, createAppropriationAction } from '../appropriation-actions';
import { APPROPRIATION_TEXT_MAX } from '../appropriation-contract';
import {
  appropriationFormSchemaFor,
  blankAppropriation,
  formTotal,
  type AppropriationFormValues,
} from '../appropriation-form-schema';
import { MAX_TRANSFERS, type TransferAccount } from '../transfer-account';
import { TransferFields, UNSUITABLE } from './transfer-fields';

const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";
const TRUNCATED =
  "The chart has more accounts than this form can list, so only the first 500 by code are offered. If you can't find an account, check its code in the chart of accounts.";

const DATES = [
  {
    name: 'yearEndDate',
    label: 'Year end',
    help: 'The last day of the year whose surplus this is.',
  },
  { name: 'agmDate', label: 'AGM date', help: 'The day the members resolved it.' },
  {
    name: 'postingDate',
    label: 'Posting date',
    help: 'The day the journal is dated: the AGM date or later.',
  },
] as const;

interface AppropriationFormProps {
  /** Edit: the draft being changed, at the version the page read. */
  draft?: { id: string; rowVersion: number };
  initial?: AppropriationFormValues;
  accounts: readonly TransferAccount[];
  truncated: boolean;
  /** Null when the reader can't see it. */
  currency: string | null;
  cancelHref: string;
  contextOrganisationId?: string;
}

/** Create or change a draft. A save replaces all of it. One idempotency key per mount. */
export function AppropriationForm({
  draft,
  initial,
  accounts,
  truncated,
  currency,
  cancelHref,
  contextOrganisationId,
}: AppropriationFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const schema = useMemo(() => appropriationFormSchemaFor(currency), [currency]);
  const {
    control,
    register,
    handleSubmit,
    setError,
    trigger,
    formState: { errors },
  } = useForm<AppropriationFormValues>({
    resolver: zodResolver(schema),
    defaultValues: initial ?? blankAppropriation(),
  });
  useUnsavedForm(control);
  const { fields, append, remove } = useFieldArray({ control, name: 'transfers' });
  const [source, statutoryReserveAmount, transfers] = useWatch({
    control,
    name: ['surplusSource', 'statutoryReserveAmount', 'transfers'],
  });
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await (draft
          ? amendAppropriationAction(draft.id, previous, formData)
          : createAppropriationAction(previous, formData));
      } catch (caught) {
        // A redirect() (the success path) must keep propagating (AGENTS.md's reducer rule).
        unstable_rethrow(caught);
        return {
          ok: false,
          formError: SUBMIT_FAILED,
          fieldErrors: {},
          code: 'network_error',
          requestId: null,
        };
      }
    },
    null,
  );
  const failure = state && !state.ok ? state : null;

  useEffect(() => {
    if (!failure) return;
    applyFieldErrors(setError, failure.fieldErrors, [
      'yearEndDate',
      'agmDate',
      'postingDate',
      'surplusSource',
      'declaredNetSurplus',
      'statutoryReserveAmount',
      'narrative',
    ]);
  }, [failure, setError]);

  const onValid = (values: AppropriationFormValues) => {
    const unsuitable = values.transfers.findIndex((transfer) =>
      accounts.some(
        (account) => account.id === transfer.accountId && account.state === 'unsuitable',
      ),
    );
    if (unsuitable !== -1) {
      setError(`transfers.${unsuitable}.accountId`, { message: UNSUITABLE }, { shouldFocus: true });
      return;
    }
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    if (draft) formData.set('rowVersion', String(draft.rowVersion));
    formData.set('valuesJson', JSON.stringify(values));
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

  const total = formTotal({ statutoryReserveAmount, transfers });
  const atLimit = fields.length >= MAX_TRANSFERS;
  const amountInput = { htmlInput: { inputMode: 'decimal', autoComplete: 'off' } } as const;

  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event) => {
        void handleSubmit(onValid)(event);
      }}
      sx={{ p: 4.5, display: 'grid', gap: 5 }}
    >
      {failure && (
        <Alert severity="error">
          {failure.formError}
          {failure.requestId && ` Reference: ${failure.requestId}`}
        </Alert>
      )}
      <Box
        sx={{
          display: 'grid',
          gap: 4,
          alignItems: 'start',
          gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(3, minmax(0, 1fr))' },
        }}
      >
        {DATES.map(({ name, label, help }) => (
          <TextField
            key={name}
            label={label}
            type="date"
            required
            {...register(name)}
            error={Boolean(errors[name])}
            helperText={errors[name]?.message ?? help}
            slotProps={{ inputLabel: { shrink: true } }}
          />
        ))}
      </Box>
      <Box sx={{ display: 'grid', gap: 3, maxWidth: 640 }}>
        <Controller
          name="surplusSource"
          control={control}
          render={({ field: { ref, ...field }, fieldState }) => (
            <FormControl component="fieldset" error={Boolean(fieldState.error)}>
              <FormLabel component="legend">Net surplus</FormLabel>
              <RadioGroup {...field}>
                <FormControlLabel
                  value="LEDGER"
                  control={<Radio slotProps={{ input: { ref } }} />}
                  label="From the ledger: what closing the year posted"
                />
                <FormControlLabel
                  value="DECLARED"
                  control={<Radio />}
                  label="Declared: for a year that ended before your opening balances"
                />
              </RadioGroup>
              {fieldState.error && <FormHelperText>{fieldState.error.message}</FormHelperText>}
            </FormControl>
          )}
        />
        {source === 'DECLARED' && (
          <TextField
            label="Declared surplus"
            required
            {...register('declaredNetSurplus')}
            error={Boolean(errors.declaredNetSurplus)}
            helperText={
              errors.declaredNetSurplus?.message ??
              "The year's net surplus from its audited accounts. Start a loss with a minus sign."
            }
            slotProps={amountInput}
          />
        )}
      </Box>
      <Box component="section" aria-labelledby="transfers-heading" sx={{ display: 'grid', gap: 4 }}>
        <Box>
          <Typography id="transfers-heading" component="h2" variant="h5">
            Transfers
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
            What moves out of retained earnings{currency === null ? '' : `, in ${currency}`}.
          </Typography>
        </Box>
        <Box sx={{ maxWidth: 640, display: 'grid' }}>
          <TextField
            label="Transfer to the statutory reserve"
            {...register('statutoryReserveAmount')}
            error={Boolean(errors.statutoryReserveAmount)}
            helperText={
              errors.statutoryReserveAmount?.message ??
              'Your regulator sets a minimum, which is checked when you submit.'
            }
            slotProps={amountInput}
          />
        </Box>
        {truncated && <Alert severity="info">{TRUNCATED}</Alert>}
        {fields.map((field, index) => (
          <TransferFields
            key={field.id}
            control={control}
            trigger={trigger}
            index={index}
            accounts={accounts}
            pending={pending}
            onRemove={() => {
              remove(index);
            }}
          />
        ))}
        <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}>
          <Button
            variant="outlined"
            startIcon={<AddOutlined />}
            disabled={atLimit || pending}
            onClick={() => {
              append(
                { accountId: '', amount: '' },
                { focusName: `transfers.${fields.length}.accountId` },
              );
            }}
          >
            Add a transfer
          </Button>
          {atLimit && (
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              An appropriation takes at most {MAX_TRANSFERS} transfers.
            </Typography>
          )}
        </Box>
        <Typography role="status" sx={{ fontWeight: 600 }}>
          Total from retained earnings:{' '}
          {currency === null ? formatDecimal(total) : formatAmount(total, currency)}
        </Typography>
      </Box>
      <TextField
        label="Narrative"
        multiline
        minRows={2}
        {...register('narrative')}
        error={Boolean(errors.narrative)}
        helperText={errors.narrative?.message ?? "Optional. It becomes the journal's narrative."}
        slotProps={{ htmlInput: { maxLength: APPROPRIATION_TEXT_MAX } }}
        sx={{ maxWidth: 640 }}
      />
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={cancelHref} variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" loading={pending}>
          {draft ? 'Save changes' : 'Create draft'}
        </Button>
      </Box>
    </Box>
  );
}
