'use client';

import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult, FormAction } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { countryOptions } from '@/modules/platform-administration/tenants/tenant-rules';
import { createMarketHoliday } from '../market-holiday-actions';
import { marketHolidayFormSchema, type MarketHolidayForm } from '../market-holiday-rules';

const FIELDS = ['marketCode', 'holidayDate', 'name', 'sourceCitation'] as const;

/** The platform's refusals that name one field of this form; any other is the form-level message. */
const FIELD_OF_CODE: Readonly<Record<string, (typeof FIELDS)[number]>> = {
  'lifecycle.market_holiday_market_invalid': 'marketCode',
  'lifecycle.market_holiday_date_not_future': 'holidayDate',
  'lifecycle.market_holiday_exists': 'holidayDate',
  'lifecycle.market_holiday_text_invalid': 'name',
};

const SUBMIT_FAILED =
  "We couldn't confirm this holiday. Try again; it's safe to retry. If it keeps failing, reload the page.";

export interface MarketHolidayFormProps {
  /** The organisation the page rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
  action?: FormAction;
  /** Where Cancel goes: the list the holiday is added to. */
  listHref: string;
}

/**
 * Adds a market holiday (React Hook Form and the zod resolver, AGENTS.md). One idempotency key per
 * mount, so a retry replays. A refused date, market or name returns to its own field; the platform
 * applies a holiday at once, so a success opens the list where it shows.
 */
export function MarketHolidayForm({
  contextOrganisationId,
  action = createMarketHoliday,
  listHref,
}: MarketHolidayFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<MarketHolidayForm>({
    resolver: zodResolver(marketHolidayFormSchema),
    defaultValues: { marketCode: '', holidayDate: '', name: '', sourceCitation: '' },
  });
  useUnsavedForm(control);
  const submitRef = useRef<HTMLButtonElement>(null);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await action(previous, formData);
      } catch (caught) {
        // The success path is a redirect(), which must keep propagating (AGENTS.md, I1).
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
    const field = failure.code ? FIELD_OF_CODE[failure.code] : undefined;
    const fieldErrors = field
      ? { ...failure.fieldErrors, [field]: failure.formError }
      : failure.fieldErrors;
    applyFieldErrors(setError, fieldErrors, FIELDS);
    if (!FIELDS.some((name) => fieldErrors[name] !== undefined)) {
      submitRef.current?.focus();
    }
  }, [failure, setError]);

  const onValid = (values: MarketHolidayForm) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    for (const name of FIELDS) formData.set(name, values[name]);
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

  const fieldFailure = failure?.code ? FIELD_OF_CODE[failure.code] : undefined;

  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event) => {
        void handleSubmit(onValid)(event);
      }}
      sx={{ p: 4.5, maxWidth: 640, display: 'grid', gap: 4 }}
    >
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        No second person decides a holiday. It applies at once, to every institution in the market.
      </Typography>
      {failure && (fieldFailure === undefined || failure.requestId) && (
        <Alert severity="error">
          {fieldFailure === undefined
            ? failure.formError
            : 'The platform refused this holiday. Its reason is on the field.'}
          {failure.requestId && ` Reference: ${failure.requestId}`}
        </Alert>
      )}
      {Object.keys(errors).length > 0 && (
        <Alert severity="error">
          Check the highlighted fields:{' '}
          {FIELDS.filter((name) => errors[name])
            .map((name) => LABELS[name])
            .join(', ')}
          .
        </Alert>
      )}
      <Controller
        name="marketCode"
        control={control}
        render={({ field }) => (
          <TextField
            select
            label="Market"
            value={field.value}
            onChange={(event) => {
              field.onChange(event.target.value);
            }}
            onBlur={field.onBlur}
            inputRef={field.ref}
            error={Boolean(errors.marketCode)}
            helperText={errors.marketCode?.message ?? 'The country the holiday applies to.'}
            required
          >
            {countryOptions().map((option) => (
              <MenuItem key={option.value} value={option.value}>
                {option.label}
              </MenuItem>
            ))}
          </TextField>
        )}
      />
      <TextField
        label="Holiday date"
        type="date"
        required
        slotProps={{ inputLabel: { shrink: true } }}
        error={Boolean(errors.holidayDate)}
        helperText={
          errors.holidayDate?.message ??
          "At least two days ahead (UTC), and after every institution's business date in this market."
        }
        {...register('holidayDate')}
      />
      <TextField
        label="Holiday name"
        required
        error={Boolean(errors.name)}
        helperText={errors.name?.message ?? 'Up to 200 characters.'}
        {...register('name')}
      />
      <TextField
        label="Source citation"
        required
        multiline
        minRows={2}
        error={Boolean(errors.sourceCitation)}
        helperText={
          errors.sourceCitation?.message ??
          'The notice, gazette or regulation that makes the day a holiday. Up to 500 characters.'
        }
        {...register('sourceCitation')}
      />
      <Box sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
        <Button component={NextLink} href={listHref} variant="text">
          Cancel
        </Button>
        <Button ref={submitRef} type="submit" variant="contained" loading={pending}>
          Add holiday
        </Button>
      </Box>
    </Box>
  );
}

const LABELS: Record<(typeof FIELDS)[number], string> = {
  marketCode: 'Market',
  holidayDate: 'Holiday date',
  name: 'Holiday name',
  sourceCitation: 'Source citation',
};
