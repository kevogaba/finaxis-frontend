'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { z } from 'zod';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Dialog from '@mui/material/Dialog';
import DialogContent from '@mui/material/DialogContent';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import SearchOutlined from '@mui/icons-material/SearchOutlined';
import { StatusChip } from '@/components/data-display/status-chip';
import { useApplicationContext } from '@/components/shell/organization-context';
import { useUnsavedChangesGuard } from '@/components/navigation/unsaved-changes';
import { searchResponseSchema } from '@/modules/administration/search/search-contract';
import {
  searchOptions,
  searchText,
  type SearchOption,
} from '@/modules/administration/search/search-rules';

const SEARCH_DELAY_MS = 300;
const FIELD_LABEL = 'Search the institution';

type Outcome = 'idle' | 'loading' | 'done' | 'failed' | 'forbidden';

async function search(
  q: string,
  signal: AbortSignal,
): Promise<z.output<typeof searchResponseSchema>> {
  const response = await fetch(`/api/tenant/search?${new URLSearchParams({ q }).toString()}`, {
    signal,
  });
  if (!response.ok) throw new SearchFailed(response.status);
  return searchResponseSchema.parse(await response.json());
}

class SearchFailed extends Error {
  constructor(readonly status: number) {
    super(`Search failed with status ${status}.`);
    this.name = 'SearchFailed';
  }
}

/** The grouped results box: debounced, with stale requests aborted, and keyboard navigation from
 * MUI's Autocomplete. Choosing an option opens its record. */
function SearchBox({
  canOpenMembers,
  onNavigate,
}: {
  canOpenMembers: boolean;
  onNavigate?: () => void;
}) {
  const router = useRouter();
  const { guard } = useUnsavedChangesGuard();
  const [input, setInput] = useState('');
  const [open, setOpen] = useState(false);
  // The answer is kept with the text that produced it, so a newer text never shows an older list.
  const [answer, setAnswer] = useState<{ text: string; options: readonly SearchOption[] }>({
    text: '',
    options: [],
  });
  const [outcome, setOutcome] = useState<Outcome>('idle');
  const text = searchText(input);

  useEffect(() => {
    if (text === null) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setOutcome('loading');
      search(text, controller.signal)
        .then((found) => {
          setAnswer({ text, options: searchOptions(found, { canOpenMembers }) });
          setOutcome('done');
        })
        .catch((caught: unknown) => {
          if (controller.signal.aborted) return;
          setAnswer({ text, options: [] });
          setOutcome(
            caught instanceof SearchFailed && caught.status === 403 ? 'forbidden' : 'failed',
          );
        });
    }, SEARCH_DELAY_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text, canOpenMembers]);

  // Under two characters there is nothing to show: the last answer is not for this text.
  const shown = text !== null && answer.text === text ? answer.options : [];
  const message =
    outcome === 'loading' || (text !== null && answer.text !== text)
      ? 'Searching…'
      : outcome === 'forbidden'
        ? "You can't search in this context."
        : outcome === 'failed'
          ? "Search isn't available right now."
          : 'No matches';

  return (
    <Autocomplete<SearchOption>
      size="small"
      autoHighlight
      // A search field has no use for the dropdown arrow, which would also sit over the input.
      forcePopupIcon={false}
      // Open only for a searchable text; the platform already filtered, so the list is as is.
      open={open && text !== null}
      onOpen={() => {
        setOpen(true);
      }}
      onClose={() => {
        setOpen(false);
      }}
      getOptionDisabled={(option) => option.href === null}
      options={shown}
      filterOptions={(all) => all}
      groupBy={(option) => option.group}
      getOptionLabel={(option) => option.label}
      getOptionKey={(option) => `${option.group}:${option.id}`}
      isOptionEqualToValue={(option, chosen) =>
        option.id === chosen.id && option.group === chosen.group
      }
      inputValue={input}
      value={null}
      clearOnBlur
      noOptionsText={message}
      sx={{ width: '100%' }}
      onInputChange={(_event, next, reason) => {
        if (reason === 'input' || reason === 'clear') setInput(next);
        if (reason === 'input') setOpen(true);
        if (reason === 'reset') setInput('');
      }}
      onChange={(_event, chosen) => {
        if (!chosen?.href) return;
        onNavigate?.();
        setInput('');
        const { href } = chosen;
        guard(() => {
          router.push(href);
        });
      }}
      // MUI's default group is an `li` inside the listbox, which ARIA does not allow: the group is a
      // presentational wrapper around a labelled `group` of options.
      renderGroup={({ key, group, children }) => (
        <li key={key} role="presentation">
          <Typography
            variant="overline"
            role="presentation"
            sx={{ display: 'block', px: 2, pt: 1, color: 'text.secondary' }}
          >
            {group}
          </Typography>
          <ul role="group" aria-label={group} style={{ padding: 0 }}>
            {children}
          </ul>
        </li>
      )}
      renderOption={({ key, ...optionProps }, option) => (
        <Box
          component="li"
          key={key}
          {...optionProps}
          sx={{ display: 'flex', gap: 2, justifyContent: 'space-between' }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" noWrap sx={{ fontWeight: 700 }}>
              {option.label}
            </Typography>
            <Typography variant="caption" component="p" noWrap sx={{ color: 'text.secondary' }}>
              {option.secondary}
            </Typography>
          </Box>
          <StatusChip value={option.status} />
        </Box>
      )}
      renderInput={(params) => (
        <TextField
          {...params}
          placeholder="Search people, branches, roles…"
          slotProps={{
            ...params.slotProps,
            htmlInput: { ...params.slotProps.htmlInput, 'aria-label': FIELD_LABEL, maxLength: 64 },
            input: {
              ...params.slotProps.input,
              startAdornment: (
                <InputAdornment position="start">
                  <SearchOutlined fontSize="small" aria-hidden="true" />
                </InputAdornment>
              ),
            },
          }}
        />
      )}
    />
  );
}

/** The institution workspace's app-bar search (BG-19): a field from `xl` up, where the bar has
 * room for it, and below that an icon button that opens the same field in a full-width dialog. */
export function GlobalSearch({ canOpenMembers }: { canOpenMembers: boolean }) {
  const { organization, branch } = useApplicationContext();
  // A different institution or branch is a different search: nothing typed or found carries over.
  const contextKey = `${organization.id}:${branch?.id ?? 'all'}`;
  const [open, setOpen] = useState(false);
  const dialogBox = useRef<HTMLDivElement>(null);
  return (
    <>
      <Box
        sx={{
          display: { xs: 'none', xl: 'block' },
          flex: '0 10 320px',
          minWidth: 0,
          // The header gives the field what is left, so the input may shrink below MUI's own floor.
          '& .MuiAutocomplete-inputRoot, & .MuiAutocomplete-input': { minWidth: 0 },
        }}
      >
        <SearchBox key={contextKey} canOpenMembers={canOpenMembers} />
      </Box>
      <IconButton
        aria-label={FIELD_LABEL}
        aria-haspopup="dialog"
        onClick={() => {
          setOpen(true);
        }}
        sx={{ display: { xs: 'inline-flex', xl: 'none' } }}
      >
        <SearchOutlined />
      </IconButton>
      <Dialog
        open={open}
        onClose={() => {
          setOpen(false);
        }}
        fullWidth
        maxWidth="sm"
        aria-label={FIELD_LABEL}
        slotProps={{
          paper: { sx: { alignSelf: 'flex-start', m: 2, width: 'calc(100% - 32px)' } },
          // The keyboard starts in the field once the dialog has opened (no `autoFocus` prop).
          transition: {
            onEntered: () => {
              dialogBox.current?.querySelector('input')?.focus();
            },
          },
        }}
      >
        <DialogContent ref={dialogBox}>
          <SearchBox
            key={contextKey}
            canOpenMembers={canOpenMembers}
            onNavigate={() => {
              setOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
