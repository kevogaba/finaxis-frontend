'use client';

import {
  startTransition,
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  type SyntheticEvent,
} from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Controller, useFieldArray, useForm, useWatch, type FieldErrors } from 'react-hook-form';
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
import { WizardForm, type WizardStep } from '@/components/data-display/wizard-form';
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
import { MAX_TRANSFERS, TRANSFERS_PER_STEP, type TransferAccount } from '../transfer-account';
import { ReserveAccountField, UNSUITABLE } from './reserve-account-field';
import { TransferFields } from './transfer-fields';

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

const YEAR = 0;
const RESERVE = 1;
const TRANSFERS = 2;
/** The year, the reserve and the dividend, then the other transfers, four to a step. */
function stepsFor(count: number): WizardStep[] {
  const pages = Math.max(1, Math.ceil(count / TRANSFERS_PER_STEP));
  return [
    { label: 'The year', helper: 'Dates and surplus' },
    { label: 'Reserve and dividend', helper: 'What the law and the members set aside' },
    ...Array.from({ length: pages }, (_, page) => {
      const first = page * TRANSFERS_PER_STEP + 1;
      const last = Math.min(count, first + TRANSFERS_PER_STEP - 1);
      return {
        label:
          pages === 1
            ? 'Other transfers'
            : first === last
              ? `Transfer ${first}`
              : `Transfers ${first} to ${last}`,
        helper: 'To your other reserves',
      };
    }),
  ];
}
const YEAR_FIELDS = [
  'yearEndDate',
  'agmDate',
  'postingDate',
  'surplusSource',
  'declaredNetSurplus',
] as const;
const RESERVE_FIELDS = [
  'statutoryReserveAmount',
  'dividendAccountId',
  'dividendAmount',
  'narrative',
] as const;
const FIELDS = [...YEAR_FIELDS, ...RESERVE_FIELDS] as const;
/** The first step with one of these errors, `null` where it is none of a named field's. */
function stepOf(errors: Partial<Record<string, unknown>>): number | null {
  if (YEAR_FIELDS.some((name) => errors[name] !== undefined)) return YEAR;
  return RESERVE_FIELDS.some((name) => errors[name] !== undefined) ? RESERVE : null;
}
const stepOfTransfer = (index: number) => TRANSFERS + Math.floor(index / TRANSFERS_PER_STEP);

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

/**
 * Create or change a draft in steps of at most eight fields: the year, the reserve and the dividend,
 * then the other transfers, four to a step. A save replaces all of the draft. One idempotency key per
 * mount.
 */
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
  const [active, setActive] = useState(YEAR);
  const failureRef = useRef<HTMLDivElement>(null);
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
  const [source, statutoryReserveAmount, transfers, dividendAmount] = useWatch({
    control,
    name: ['surplusSource', 'statutoryReserveAmount', 'transfers', 'dividendAmount'],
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

  // React's "previous value" pattern, as in the other wizards: a refusal of a field on the first
  // step is shown there.
  const [seenFailure, setSeenFailure] = useState(failure);
  if (failure !== seenFailure) {
    setSeenFailure(failure);
    const step = failure && stepOf(failure.fieldErrors);
    if (step !== null) setActive(step);
  }

  useEffect(() => {
    if (!failure) return;
    applyFieldErrors(setError, failure.fieldErrors, FIELDS);
    if (!FIELDS.some((name) => failure.fieldErrors[name] !== undefined)) {
      failureRef.current?.focus();
    }
  }, [failure, setError]);

  const onValid = (values: AppropriationFormValues) => {
    const isUnsuitable = (id: string) =>
      accounts.some((account) => account.id === id && account.state === 'unsuitable');
    if (isUnsuitable(values.dividendAccountId)) {
      setActive(RESERVE);
      setError('dividendAccountId', { message: UNSUITABLE }, { shouldFocus: true });
      return;
    }
    const unsuitable = values.transfers.findIndex((transfer) => isUnsuitable(transfer.accountId));
    if (unsuitable !== -1) {
      setActive(stepOfTransfer(unsuitable));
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

  const onInvalid = (invalid: FieldErrors<AppropriationFormValues>) => {
    const transfer = Array.isArray(invalid.transfers)
      ? invalid.transfers.findIndex((error) => error !== undefined)
      : -1;
    const step = stepOf(invalid) ?? (transfer === -1 ? null : stepOfTransfer(transfer));
    if (step !== null) setActive(step);
  };
  const steps = stepsFor(fields.length);
  const lastStep = steps.length - 1;
  const firstShown = (active - TRANSFERS) * TRANSFERS_PER_STEP;
  /** Checks what the open step holds, and says whether the form may move on. */
  const checkStep = () => {
    if (active === YEAR) return trigger([...YEAR_FIELDS], { shouldFocus: true });
    if (active === RESERVE) return trigger([...RESERVE_FIELDS], { shouldFocus: true });
    const shown = fields.slice(firstShown, firstShown + TRANSFERS_PER_STEP);
    return trigger(
      shown.flatMap((_, at) => [
        `transfers.${firstShown + at}.accountId` as const,
        `transfers.${firstShown + at}.amount` as const,
      ]),
      { shouldFocus: true },
    );
  };
  const addTransfer = () => {
    const blank = { accountId: '', amount: '' };
    if (fields.length < firstShown + TRANSFERS_PER_STEP) {
      append(blank, { focusName: `transfers.${fields.length}.accountId` });
      return;
    }
    // The step is full: the next one opens once this one is right, at its heading.
    void checkStep().then((valid) => {
      if (!valid) return;
      append(blank, { shouldFocus: false });
      setActive(active + 1);
    });
  };
  const onSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    if (active === lastStep) {
      void handleSubmit(onValid, onInvalid)(event);
      return;
    }
    event.preventDefault();
    void checkStep().then((valid) => {
      if (valid) setActive(active + 1);
    });
  };

  const total = formTotal({ statutoryReserveAmount, transfers, dividendAmount });
  const nothing = errors.transfers?.root?.message ?? errors.transfers?.message;
  const atLimit = fields.length >= MAX_TRANSFERS;
  const amountInput = { htmlInput: { inputMode: 'decimal', autoComplete: 'off' } } as const;

  return (
    <WizardForm
      label={draft ? 'Edit appropriation' : 'New appropriation'}
      steps={steps}
      active={active}
      onSubmit={onSubmit}
      onBack={() => {
        setActive(active - 1);
      }}
      cancelHref={cancelHref}
      submitLabel={draft ? 'Save changes' : 'Create draft'}
      pending={pending}
      alerts={
        failure && (
          <Alert ref={failureRef} tabIndex={-1} severity="error">
            {failure.formError}
            {failure.requestId && ` Reference: ${failure.requestId}`}
          </Alert>
        )
      }
    >
      {active === YEAR && (
        <>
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
        </>
      )}
      {active === RESERVE && (
        <>
          {truncated && <Alert severity="info">{TRUNCATED}</Alert>}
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
          <Box
            sx={{
              display: 'grid',
              gap: 3,
              alignItems: 'start',
              gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 2fr) minmax(0, 1fr)' },
            }}
          >
            <ReserveAccountField
              control={control}
              trigger={trigger}
              name="dividendAccountId"
              label="Dividend account"
              help="Optional. The equity account that holds the members' dividend until it's declared."
              accounts={accounts}
            />
            <TextField
              label="Dividend amount"
              {...register('dividendAmount')}
              error={Boolean(errors.dividendAmount)}
              helperText={errors.dividendAmount?.message ?? 'The most the dividend may take.'}
              slotProps={amountInput}
            />
          </Box>
          <TextField
            label="Narrative"
            multiline
            minRows={2}
            {...register('narrative')}
            error={Boolean(errors.narrative)}
            helperText={
              errors.narrative?.message ?? "Optional. It becomes the journal's narrative."
            }
            slotProps={{ htmlInput: { maxLength: APPROPRIATION_TEXT_MAX } }}
            sx={{ maxWidth: 640 }}
          />
        </>
      )}
      {active >= TRANSFERS && (
        <>
          {truncated && <Alert severity="info">{TRUNCATED}</Alert>}
          {fields.length === 0 && (
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              Optional. Add a transfer for each other reserve the members agreed on.
            </Typography>
          )}
          {fields.slice(firstShown, firstShown + TRANSFERS_PER_STEP).map((field, at) => (
            <TransferFields
              key={field.id}
              control={control}
              trigger={trigger}
              index={firstShown + at}
              accounts={accounts}
              pending={pending}
              onRemove={() => {
                remove(firstShown + at);
                // The last one of a step takes its step with it.
                setActive(Math.min(active, stepsFor(fields.length - 1).length - 1));
              }}
            />
          ))}
          {active === lastStep && (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}>
              {atLimit ? (
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  An appropriation takes at most {MAX_TRANSFERS} transfers.
                </Typography>
              ) : (
                <Button
                  variant="outlined"
                  startIcon={<AddOutlined />}
                  disabled={pending}
                  onClick={addTransfer}
                >
                  Add a transfer
                </Button>
              )}
            </Box>
          )}
          {nothing !== undefined && (
            <Typography role="alert" variant="body2" sx={{ color: 'error.main' }}>
              {nothing}
            </Typography>
          )}
        </>
      )}
      {active !== YEAR && (
        <Typography role="status" sx={{ fontWeight: 600 }}>
          Total from retained earnings:{' '}
          {currency === null ? formatDecimal(total) : formatAmount(total, currency)}
        </Typography>
      )}
    </WizardForm>
  );
}
