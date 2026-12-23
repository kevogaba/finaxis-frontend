'use client';

import { useId } from 'react';
import {
  Controller,
  useFieldArray,
  useWatch,
  type Control,
  type FieldErrors,
  type UseFormSetValue,
  type UseFormTrigger,
} from 'react-hook-form';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { convertAmount, isPositiveAmount } from '@/lib/accounting/money';
import type { AccountOption } from '../account-options';
import type { JournalFormValues, JournalLineFormValues } from '../journal-form-schema';
import { AccountPicker } from './account-picker';
import { JournalTotalsBar } from './journal-totals-bar';

const MAX_LINES = 200;
const MIN_LINES = 2;
const DECIMAL = /^\d+(\.\d+)?$/;

/** A line the form starts with: no account, the side given, every amount blank. */
const blankLine = (side: 'DEBIT' | 'CREDIT'): JournalLineFormValues => ({
  accountId: '',
  side,
  amount: '',
  currencyCode: '',
  narrative: '',
  rate: '',
  functionalAmount: '',
  settlesAtCarrying: false,
});

/** A field error's message, when the error carries one (an array of row errors carries none). */
function messageOf(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('message' in error)) return undefined;
  return typeof error.message === 'string' ? error.message : undefined;
}

/**
 * The array-level message of `lines` (the balance, the line count). React Hook Form keeps it on the
 * array's `root` once the array has row errors, and as the error itself otherwise.
 */
export function linesMessage(lines: unknown): string | undefined {
  const root =
    typeof lines === 'object' && lines !== null && 'root' in lines ? lines.root : undefined;
  return messageOf(root) ?? messageOf(lines);
}

/** Whether `lines` carries any error: its own message, or an error on one of its lines. */
export function hasLinesError(lines: unknown): boolean {
  if (linesMessage(lines) !== undefined) return true;
  return Array.isArray(lines) && lines.some((row) => row !== undefined && row !== null);
}

interface JournalLinesStepProps {
  control: Control<JournalFormValues>;
  setValue: UseFormSetValue<JournalFormValues>;
  trigger: UseFormTrigger<JournalFormValues>;
  errors: FieldErrors<JournalFormValues>;
  options: readonly AccountOption[];
  truncated: boolean;
  /** `null` when unknown: each line then shows both rate fields (R9). */
  functionalCurrency: string | null;
}

const ROW_CARD = {
  display: 'grid',
  gap: 3,
  p: 4,
  border: 1,
  borderColor: 'divider',
  borderRadius: 2,
} as const;

const ROW_FIELDS = {
  display: 'grid',
  gap: 3,
  gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' },
} as const;

/**
 * The lines step (R9, R10): one card per line under one `useFieldArray`. A line's account sets its
 * currency; with the functional currency known, a foreign line's functional amount is computed from its
 * amount and rate, exactly (`convertAmount`), and written back with `setValue`.
 */
export function JournalLinesStep({
  control,
  setValue,
  trigger,
  errors,
  options,
  truncated,
  functionalCurrency,
}: JournalLinesStepProps) {
  const alertId = useId();
  const limitId = useId();
  const { fields, append, remove } = useFieldArray({ control, name: 'lines' });
  const lines = useWatch({ control, name: 'lines' });

  const ownMessage = linesMessage(errors.lines);
  const alert =
    ownMessage ?? (hasLinesError(errors.lines) ? 'Check the highlighted lines.' : undefined);

  /** A foreign line's functional amount from its amount and rate; '' when either is not yet a number. */
  const converted = (amount: string, rate: string, currencyCode: string): string => {
    if (functionalCurrency === null || currencyCode === functionalCurrency) return '';
    if (
      !DECIMAL.test(amount) ||
      !DECIMAL.test(rate) ||
      !isPositiveAmount(amount) ||
      !isPositiveAmount(rate)
    ) {
      return '';
    }
    return convertAmount(amount, rate, functionalCurrency);
  };

  /** A chosen account sets the line's currency; a functional-currency account drops the rate pair. */
  const chooseAccount = (index: number, option: AccountOption | null) => {
    // The flag belongs to the balance of the account it was set on.
    setValue(`lines.${index}.settlesAtCarrying`, false);
    if (option === null) {
      setValue(`lines.${index}.currencyCode`, '');
      return;
    }
    const row = lines[index];
    if (row === undefined) return;
    setValue(`lines.${index}.currencyCode`, option.currencyCode);
    if (functionalCurrency === null) return;
    const rate = option.currencyCode === functionalCurrency ? '' : row.rate;
    setValue(`lines.${index}.rate`, rate);
    setValue(`lines.${index}.functionalAmount`, converted(row.amount, rate, option.currencyCode));
  };

  const atLimit = fields.length >= MAX_LINES;
  const atMinimum = fields.length <= MIN_LINES;

  return (
    <Box sx={{ display: 'grid', gap: 4 }}>
      <Box
        role="group"
        aria-label="Journal lines"
        aria-describedby={alert === undefined ? undefined : alertId}
        sx={{ display: 'grid', gap: 4 }}
      >
        {alert !== undefined && (
          <Alert id={alertId} severity="error">
            {alert}
          </Alert>
        )}
        {fields.map((field, index) => {
          const row = lines[index];
          if (row === undefined) return null;
          const number = index + 1;
          const known = functionalCurrency !== null;
          // Unknown: every line shows both rate inputs. Known: only a foreign line does (R9).
          const foreign =
            !known || (row.currencyCode !== '' && row.currencyCode !== functionalCurrency);
          const monetary =
            options.find((option) => option.id === row.accountId)?.isMonetary ?? false;
          // A saved flag always shows, so it can be cleared.
          const settles = row.settlesAtCarrying === true || (known && foreign && monetary);
          return (
            <Box key={field.id} role="group" aria-label={`Line ${number}`} sx={ROW_CARD}>
              <Box sx={ROW_FIELDS}>
                <AccountPicker
                  control={control}
                  trigger={trigger}
                  name={`lines.${index}.accountId`}
                  label={`Account ${number}`}
                  options={options}
                  truncated={truncated}
                  onChoose={(option) => {
                    chooseAccount(index, option);
                  }}
                />
                <Controller
                  name={`lines.${index}.side`}
                  control={control}
                  render={({ field: side, fieldState }) => (
                    <TextField
                      select
                      label={`Side ${number}`}
                      value={side.value}
                      onChange={side.onChange}
                      onBlur={side.onBlur}
                      inputRef={side.ref}
                      error={Boolean(fieldState.error)}
                      helperText={fieldState.error?.message}
                    >
                      <MenuItem value="DEBIT">Debit</MenuItem>
                      <MenuItem value="CREDIT">Credit</MenuItem>
                    </TextField>
                  )}
                />
                <Controller
                  name={`lines.${index}.amount`}
                  control={control}
                  render={({ field: amount, fieldState }) => (
                    <TextField
                      label={`Amount ${number}`}
                      value={amount.value}
                      inputRef={amount.ref}
                      onBlur={amount.onBlur}
                      onChange={(event) => {
                        const value = event.target.value;
                        amount.onChange(value);
                        if (known) {
                          setValue(
                            `lines.${index}.functionalAmount`,
                            converted(value, row.rate, row.currencyCode),
                          );
                        }
                      }}
                      error={Boolean(fieldState.error)}
                      helperText={fieldState.error?.message}
                      slotProps={{ htmlInput: { inputMode: 'decimal' } }}
                    />
                  )}
                />
                <TextField
                  label={`Currency ${number}`}
                  value={row.currencyCode}
                  slotProps={{ htmlInput: { readOnly: true } }}
                  helperText="Set by the account."
                />
                {foreign && (
                  <Controller
                    name={`lines.${index}.rate`}
                    control={control}
                    render={({ field: rate, fieldState }) => (
                      <TextField
                        label={`Exchange rate ${number}`}
                        value={rate.value}
                        inputRef={rate.ref}
                        onBlur={rate.onBlur}
                        onChange={(event) => {
                          const value = event.target.value;
                          rate.onChange(value);
                          if (known) {
                            setValue(
                              `lines.${index}.functionalAmount`,
                              converted(row.amount, value, row.currencyCode),
                            );
                          }
                        }}
                        error={Boolean(fieldState.error)}
                        helperText={
                          fieldState.error?.message ??
                          (known
                            ? undefined
                            : "Leave both blank for a line in your organisation's functional currency.")
                        }
                        slotProps={{ htmlInput: { inputMode: 'decimal' } }}
                      />
                    )}
                  />
                )}
                {foreign && (
                  <Controller
                    name={`lines.${index}.functionalAmount`}
                    control={control}
                    render={({ field: functional, fieldState }) => (
                      <TextField
                        label={`Functional amount ${number}`}
                        value={functional.value}
                        inputRef={functional.ref}
                        onBlur={functional.onBlur}
                        onChange={functional.onChange}
                        error={Boolean(fieldState.error)}
                        helperText={
                          fieldState.error?.message ??
                          (known
                            ? functional.value === ''
                              ? 'Enter a valid amount and exchange rate to calculate this.'
                              : 'Calculated from the amount and the rate.'
                            : undefined)
                        }
                        slotProps={{
                          htmlInput: { inputMode: 'decimal', readOnly: known },
                        }}
                      />
                    )}
                  />
                )}
                <Controller
                  name={`lines.${index}.narrative`}
                  control={control}
                  render={({ field: narrative, fieldState }) => (
                    <TextField
                      label={`Narrative ${number}`}
                      value={narrative.value}
                      inputRef={narrative.ref}
                      onBlur={narrative.onBlur}
                      onChange={narrative.onChange}
                      error={Boolean(fieldState.error)}
                      helperText={fieldState.error?.message ?? 'Optional.'}
                      slotProps={{ htmlInput: { maxLength: 500 } }}
                    />
                  )}
                />
              </Box>
              {settles && (
                <Controller
                  name={`lines.${index}.settlesAtCarrying`}
                  control={control}
                  render={({ field: flag }) => (
                    <Box>
                      <FormControlLabel
                        label="Settles at the carrying value"
                        control={
                          <Checkbox
                            checked={flag.value === true}
                            onChange={(event) => {
                              flag.onChange(event.target.checked);
                            }}
                            onBlur={flag.onBlur}
                            slotProps={{
                              input: {
                                ref: flag.ref,
                                'aria-label': `Settles at the carrying value, line ${number}`,
                                'aria-describedby': `${limitId}-settles-${number}`,
                              },
                            }}
                          />
                        }
                      />
                      <FormHelperText id={`${limitId}-settles-${number}`}>
                        For paying or collecting a foreign balance. Enter today&apos;s rate:
                        approval posts the line at the value in the books and adds the realised gain
                        or loss.
                      </FormHelperText>
                    </Box>
                  )}
                />
              )}
              <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                <Button
                  size="small"
                  aria-label={`Remove line ${number}`}
                  disabled={atMinimum}
                  onClick={() => {
                    remove(index);
                  }}
                >
                  Remove
                </Button>
              </Box>
            </Box>
          );
        })}
      </Box>
      <Box sx={{ display: 'grid', gap: 2, justifyItems: 'start' }}>
        <Button
          variant="outlined"
          aria-describedby={atLimit ? limitId : undefined}
          disabled={atLimit}
          onClick={() => {
            append(blankLine(fields.length % 2 === 0 ? 'DEBIT' : 'CREDIT'));
          }}
        >
          Add line
        </Button>
        {atLimit && (
          <Typography id={limitId} variant="body2" sx={{ color: 'text.secondary' }}>
            A journal can have at most 200 lines.
          </Typography>
        )}
      </Box>
      <JournalTotalsBar lines={lines} functionalCurrency={functionalCurrency} />
    </Box>
  );
}
