'use client';

import { useEffect, useRef } from 'react';
import { Controller, type Control, type UseFormTrigger } from 'react-hook-form';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import type { PackOption } from '../../regulatory/pack-contract';
import type { TenantDraftValues } from '../tenant-rules';
import type { PackStatus } from './use-country-packs';

const LABEL = 'Regulatory pack';
const NO_COUNTRY = 'Choose a country to list its regulatory packs.';
const NO_ACCESS = "You can't list regulatory packs, so none can be chosen here.";
const FAILED = "The packs for this country couldn't be loaded.";
const MORE = 'Only the first 100 active packs for this country are listed.';
const NONE = 'No regulatory pack is active for this country.';

interface TenantPackFieldProps {
  control: Control<TenantDraftValues>;
  trigger: UseFormTrigger<TenantDraftValues>;
  status: PackStatus;
  /** The message that blocks Continue or retires the stored pack, once it applies (the wizard's). */
  blocked: string | null;
  /** A Retry of the pack read is in flight: Retry stays mounted (disabled to clicks) until it lands. */
  retrying: boolean;
  onRetry: () => void;
}

/**
 * The Institution step's regulatory pack, chosen from the Country's packs. A stored pack a read
 * cannot list (no access) is shown as read-only text; a retired one stays visible, so its error has
 * something to name. The status line is a live region, so the loading and the results are announced.
 */
export function TenantPackField({
  control,
  trigger,
  status,
  blocked,
  retrying,
  onRetry,
}: TenantPackFieldProps) {
  const retryRef = useRef<HTMLButtonElement>(null);
  const packInputRef = useRef<HTMLInputElement | null>(null);
  const retryPending = useRef(false);
  // A Retry click keeps focus where the user put it while the read runs, then moves it deliberately
  // once the answer lands: to Retry again when it failed, to the pack when it can take a choice.
  useEffect(() => {
    if (!retryPending.current || status.kind === 'loading' || retrying) return;
    retryPending.current = false;
    if (status.kind === 'failed') retryRef.current?.focus();
    else packInputRef.current?.focus();
  }, [status.kind, retrying]);
  const onRetryClick = () => {
    if (status.kind === 'loading' || retrying) return;
    retryPending.current = true;
    onRetry();
  };

  return (
    <Controller
      name="regulatoryPackCode"
      control={control}
      render={({ field, fieldState }) => {
        const value = field.value;
        const error = blocked ?? fieldState.error?.message ?? null;
        if (status.kind === 'no-access' && value !== '') {
          return (
            <TextField
              label={LABEL}
              value={value}
              slotProps={{ htmlInput: { readOnly: true } }}
              inputRef={(node: HTMLInputElement | null) => {
                field.ref(node);
                packInputRef.current = node;
              }}
              error={error !== null}
              helperText={error ?? NO_ACCESS}
            />
          );
        }
        const ready = status.kind === 'ready';
        const options: readonly PackOption[] = status.kind === 'ready' ? status.options : [];
        // A stored pack the list lacks keeps its code, so its error has something to name.
        const listed =
          value !== '' && !options.some((option) => option.value === value)
            ? [{ value, label: value }, ...options]
            : options;
        const text = error ?? statusText(status);
        return (
          <>
            <Autocomplete
              options={listed}
              value={listed.find((option) => option.value === value) ?? null}
              disabled={!ready}
              onChange={(_event, option) => {
                field.onChange(option?.value ?? '');
                if (fieldState.error) void trigger('regulatoryPackCode');
              }}
              getOptionLabel={(option) => option.label}
              isOptionEqualToValue={(option, selected) => option.value === selected.value}
              renderInput={(params) => (
                <TextField
                  {...params}
                  label={LABEL}
                  required={ready}
                  inputRef={(node: HTMLInputElement | null) => {
                    field.ref(node);
                    packInputRef.current = node;
                  }}
                  onBlur={field.onBlur}
                  error={error !== null}
                  helperText={
                    // The status is a live region; its colour stays legible when the field is disabled.
                    <Box
                      component="span"
                      role="status"
                      sx={{ color: error ? 'error.main' : 'text.secondary' }}
                    >
                      {text}
                    </Box>
                  }
                />
              )}
            />
            {(status.kind === 'failed' || retrying) && (
              <Button
                ref={retryRef}
                size="small"
                variant="outlined"
                aria-disabled={retrying || status.kind === 'loading'}
                onClick={onRetryClick}
              >
                Retry
              </Button>
            )}
          </>
        );
      }}
    />
  );
}

function statusText(status: PackStatus): string | null {
  switch (status.kind) {
    case 'no-country':
      return NO_COUNTRY;
    case 'loading':
      return 'Loading packs…';
    case 'no-access':
      return NO_ACCESS;
    case 'failed':
      return FAILED;
    case 'ready':
      if (status.options.length === 0) return NONE;
      return status.more ? MORE : null;
  }
}
