'use client';

import { useEffect, useState, type Ref } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { tenantUserOptionPageSchema, type TenantUserOption } from '../user-option';

interface UserPickerProps {
  /** The hidden input carrying the chosen user's id into the form's FormData. */
  name: string;
  label: string;
  required?: boolean;
  error?: string;
  helperText?: string;
  onChange?: (user: TenantUserOption | null) => void;
  /** Seeds the initial selection (uncontrolled): an edit form pre-filling an existing user. */
  defaultValue?: TenantUserOption | null;
  /** Left out of the matches: the signed-in user, where they can't add to their own access
   * (#342). */
  excludeUserId?: string;
  /** The same-origin search route; the platform workspace reads the account directory. */
  searchPath?: string;
  /** The text field, which a form focuses when the choice is refused. */
  inputRef?: Ref<HTMLInputElement>;
}

class SearchFailed extends Error {
  constructor(readonly status: number) {
    super(`User search failed with status ${status}.`);
    this.name = 'SearchFailed';
  }
}

async function searchUsers(
  path: string,
  q: string,
  signal: AbortSignal,
): Promise<readonly TenantUserOption[]> {
  const response = await fetch(`${path}?${new URLSearchParams({ q }).toString()}`, {
    signal,
  });
  if (!response.ok) throw new SearchFailed(response.status);
  return tenantUserOptionPageSchema.parse(await response.json()).items;
}

const SEARCH_DELAY_MS = 300;

/** Tenant user search (spec §9 assignment drawer, §10.1 actor filter): first 10 matches only. */
export function UserPicker({
  name,
  label,
  required,
  error,
  helperText,
  onChange,
  defaultValue,
  excludeUserId,
  searchPath = '/api/tenant/users',
  inputRef,
}: UserPickerProps) {
  const [open, setOpen] = useState(false);
  // Autocomplete itself seeds its displayed input text from this same `value` prop at mount
  // (useAutocomplete.js: `initialInputValue = getInputValue(defaultValue ?? valueProp, ...)`), so
  // seeding this state is the whole fix — no separate input-text state to sync.
  const [value, setValue] = useState<TenantUserOption | null>(defaultValue ?? null);
  const [input, setInput] = useState('');
  const [options, setOptions] = useState<readonly TenantUserOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setLoading(true);
      setFailure(null);
      searchUsers(searchPath, input.trim(), controller.signal)
        .then((items) => {
          setOptions(items.filter((item) => item.id !== excludeUserId));
          setFailure(null);
        })
        .catch((caught: unknown) => {
          if (controller.signal.aborted) return;
          setOptions([]);
          setFailure(
            caught instanceof SearchFailed && caught.status === 401
              ? 'Your session has expired. Sign in again.'
              : caught instanceof SearchFailed && caught.status === 403
                ? "You can't search users in this context."
                : "Couldn't search users. Try again.",
          );
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [input, open, excludeUserId, searchPath]);

  return (
    <>
      <Autocomplete
        open={open}
        onOpen={() => {
          setOpen(true);
        }}
        onClose={() => {
          setOpen(false);
        }}
        options={options}
        value={value}
        loading={loading}
        // The backend already filtered by `q`.
        filterOptions={(all) => all}
        isOptionEqualToValue={(option, selected) => option.id === selected.id}
        getOptionLabel={(option) => option.displayName}
        noOptionsText={
          failure ?? (input.trim() ? 'No matching users' : 'Type a name, username, or email')
        }
        onInputChange={(_event, next, reason) => {
          setInput(next);
          // Blur restores the label (clearOnBlur), but Enter with no highlighted option submits
          // the form — so drop the hidden id as soon as the typed text stops naming it.
          if (reason === 'input' && value && next !== value.displayName) {
            setValue(null);
            onChange?.(null);
          }
        }}
        onChange={(_event, next) => {
          setValue(next);
          onChange?.(next);
        }}
        renderOption={({ key, ...optionProps }, option) => (
          <Box component="li" key={key} {...optionProps}>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="body2" noWrap sx={{ fontWeight: 700 }}>
                {option.displayName}
              </Typography>
              <Typography variant="caption" component="p" noWrap sx={{ color: 'text.secondary' }}>
                {option.email}
              </Typography>
            </Box>
          </Box>
        )}
        renderInput={(params) => (
          <TextField
            {...params}
            inputRef={inputRef}
            label={label}
            required={required}
            error={Boolean(error)}
            helperText={error ?? helperText}
          />
        )}
      />
      <input type="hidden" name={name} value={value?.id ?? ''} />
    </>
  );
}
