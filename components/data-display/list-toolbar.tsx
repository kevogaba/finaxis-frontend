'use client';

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import Box from '@mui/material/Box';
import Chip from '@mui/material/Chip';
import FormControl from '@mui/material/FormControl';
import InputLabel from '@mui/material/InputLabel';
import Link from '@mui/material/Link';
import MenuItem from '@mui/material/MenuItem';
import Select from '@mui/material/Select';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import { useUnsavedChangesGuard } from '@/components/navigation/unsaved-changes';
import { useListNavigation, useListNavigationPending } from './use-list-navigation';

export type ToolbarField =
  | {
      kind: 'select';
      name: string;
      label: string;
      /** The empty option's text (the "all" choice). Omit it when the list has no "all" (a
       * scoped reader's branch filter): the select then offers only its options. */
      allLabel?: string;
      /** The option in force while the URL names none that is offered, for a list that always reads
       * one of them. */
      defaultValue?: string;
      options: readonly { value: string; label: string }[];
      /** Params to delete in the same navigation when this field changes (e.g. a stale
       * dependent filter that would otherwise leave an out-of-range Select value). */
      clears?: readonly string[];
      /** Another choice shows different rows, so what the page holds unsaved (ticked rows) is lost:
       * ask first. Other filters and paging never ask. */
      discardsUnsaved?: boolean;
    }
  | {
      kind: 'search';
      name: string;
      label: string;
      placeholder?: string;
      /** Names why the applied value is not being used; shown in the error state. */
      error?: string;
      /** The field's own length cap (default 100). */
      maxLength?: number;
      /** Params to delete in the same navigation when the search is committed (e.g. a keyset list's
       * cursor, which belongs to the old search). */
      clears?: readonly string[];
    }
  | {
      kind: 'datetime';
      name: string;
      label: string;
      /** Stores the chosen minute's last millisecond (`:59.999Z`) instead of its first, for a
       * backend `le()` comparison on sub-second timestamps (an inclusive "To" would otherwise
       * exclude almost the whole minute the user picked). */
      endOfMinute?: boolean;
    }
  | {
      kind: 'date';
      name: string;
      label: string;
      /** Params to delete in the same navigation when the date is committed (e.g. the cursor, so a
       * new window starts from the first page). */
      clears?: readonly string[];
    };

export interface ToolbarChip {
  label: string;
  removeParam: string;
}

interface ListToolbarProps {
  fields: readonly ToolbarField[];
  resultLabel: string;
  chips?: readonly ToolbarChip[];
  /** Extra controls after the fields, before the chips (e.g. the audit trail's actor search). */
  children?: ReactNode;
  /** The zone the table/drawer render times in (the organisation's, else UTC). Datetime fields
   * show a helper naming the browser's own zone whenever it differs, since entry stays in local
   * time. */
  timeZone: string;
  /** The query "Clear filters" keeps, for a list whose tab lives in the URL (e.g. `tab=holidays`).
   * Omit it and the link goes to the bare pathname, as before. */
  clearQuery?: string;
}

const ALL = '';

function subscribeNever() {
  return () => undefined;
}

/** The browser's IANA zone, client-only: SSR has no notion of it, so the server snapshot is
 * `null` and the field renders with no helper text until hydration — never a mismatched string. */
function useBrowserTimeZone(): string | null {
  return useSyncExternalStore(
    subscribeNever,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone,
    () => null,
  );
}

/** Converts a stored ISO instant to the `datetime-local` value in the browser's timezone. */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * Applies a datetime-local edit, called from both `onBlur` and Enter's `onKeyDown`:
 * - an empty value clears the filter, skipped when it is already clear;
 * - a value `new Date()` can't parse (e.g. a 5+-digit year, which HTML still accepts) is skipped
 *   rather than left to throw inside `toISOString()`;
 * - comparing the *local* forms (not ISO strings) skips a value that is the same instant in a
 *   different form — seconds `toLocalInput` already truncated, or a URL instant with no
 *   milliseconds — so tabbing through an unedited field never resets pagination;
 * - `endOfMinute` stores the chosen minute's last millisecond.
 */
function commitDatetime(
  field: Extract<ToolbarField, { kind: 'datetime' }>,
  rawValue: string,
  current: string,
  setParam: (name: string, value: string) => void,
): void {
  if (!rawValue) {
    if (current === '') return;
    setParam(field.name, '');
    return;
  }
  const parsed = new Date(rawValue);
  if (Number.isNaN(parsed.getTime())) return;
  if (rawValue === toLocalInput(current)) return;
  const iso = field.endOfMinute
    ? new Date(parsed.getTime() + 59_999).toISOString()
    : parsed.toISOString();
  setParam(field.name, iso);
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** A `yyyy-MM-dd` string that names a real calendar day (`2026-02-30` does not). */
function isCalendarDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * Applies a date edit, called from both `onBlur` and Enter's `onKeyDown`: an empty value clears the
 * filter (skipped when already clear), a value equal to the URL's is skipped, and anything else is
 * stored as the ISO `yyyy-MM-dd` the input produced, with the field's own `clears` in the same
 * navigation.
 */
function commitDate(
  field: Extract<ToolbarField, { kind: 'date' }>,
  rawValue: string,
  current: string,
  setParam: (name: string, value: string, clears?: readonly string[]) => void,
): void {
  if (rawValue === current) return;
  if (rawValue !== '' && !ISO_DATE.test(rawValue)) return;
  setParam(field.name, rawValue, field.clears);
}

/**
 * Free-text search, committed (trimmed) on Enter or blur — not per keystroke, so a commit never
 * races the text still being typed. Every URL change (a commit landing, "Clear filters",
 * Back/Forward) resets the draft to the URL value — React's "previous prop" pattern, so a cleared
 * URL never shows (or re-commits on blur) the old text.
 * ponytail: characters typed while a commit is in flight are replaced by the committed value;
 * add a debounce with a pending-commit guard if users expect live filtering.
 */
function SearchField({
  field,
  current,
  onCommit,
}: {
  field: Extract<ToolbarField, { kind: 'search' }>;
  current: string;
  onCommit: (value: string) => void;
}) {
  const [seen, setSeen] = useState(current);
  const [draft, setDraft] = useState(current);
  if (current !== seen) {
    setSeen(current);
    setDraft(current);
  }
  const commit = (raw: string) => {
    const next = raw.trim();
    if (next !== current) onCommit(next);
  };
  return (
    <TextField
      type="search"
      label={field.label}
      placeholder={field.placeholder}
      value={draft}
      sx={{ width: { xs: '100%', sm: 260 } }}
      error={Boolean(field.error)}
      helperText={field.error}
      slotProps={{ htmlInput: { maxLength: field.maxLength ?? 100 } }}
      onChange={(event) => {
        const next = event.target.value;
        setDraft(next);
        // The native `type="search"` clear (×) fires this same event with an empty value — commit
        // it immediately rather than waiting for blur, or the (now empty) box and the still-filtered
        // results disagree (gate finding V9). `commit` itself still no-ops when already empty.
        if (next === '') commit(next);
      }}
      onBlur={(event) => {
        commit(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        commit(draft);
      }}
    />
  );
}

/** Filter bar (prototype `.toolbar`). Every change rewrites the URL and returns to page 0. */
export function ListToolbar({
  fields,
  resultLabel,
  chips = [],
  children,
  timeZone,
  clearQuery,
}: ListToolbarProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const navigateList = useListNavigation();
  const { guard } = useUnsavedChangesGuard();
  const browserTimeZone = useBrowserTimeZone();
  const clearFiltersRef = useRef<HTMLAnchorElement>(null);
  // The date and datetime inputs are uncontrolled, so a navigation that lands on the URL they
  // already show (a cleared date the page redirects back to its completed value) would leave the
  // blank the user typed. When the navigation a field started settles, only that field remounts
  // from the URL; the other fields keep whatever the user is typing in them.
  const navigationPending = useListNavigationPending();
  const [remounts, setRemounts] = useState<Readonly<Record<string, number>>>({});
  const committedField = useRef<string | null>(null);
  const wasNavigationPending = useRef(false);
  useEffect(() => {
    if (wasNavigationPending.current && !navigationPending) {
      const name = committedField.current;
      committedField.current = null;
      if (name !== null)
        setRemounts((current) => ({ ...current, [name]: (current[name] ?? 0) + 1 }));
    }
    wasNavigationPending.current = navigationPending;
  }, [navigationPending]);

  const navigate = (update: (params: URLSearchParams) => void) => {
    navigateList((params) => {
      // An invalid date in the URL is dropped by the next navigation of this list (its field
      // shows empty meanwhile), so a bad value never survives a filter change.
      for (const field of fields) {
        if (field.kind !== 'date') continue;
        const raw = params.get(field.name);
        if (raw !== null && !isCalendarDate(raw)) params.delete(field.name);
      }
      update(params);
      params.delete('page');
    });
  };

  const setParam = (name: string, value: string, clears: readonly string[] = []) => {
    committedField.current = name;
    navigate((params) => {
      if (value) params.set(name, value);
      else params.delete(name);
      for (const cleared of clears) params.delete(cleared);
    });
  };

  const removeChip = (param: string) => {
    // Otherwise removal drops focus to <body> — move it to a control that stays on the page.
    clearFiltersRef.current?.focus();
    setParam(param, '');
  };

  const zoneHelperText =
    browserTimeZone && browserTimeZone !== timeZone
      ? `Your local time (${browserTimeZone})`
      : undefined;

  return (
    <Box
      sx={{
        minHeight: 64,
        px: 3.5,
        py: 2.5,
        display: 'flex',
        flexWrap: 'wrap',
        // Top-aligned, not bottom-aligned: a datetime field's helper text (shown only when the
        // browser's zone differs from the page's) makes that field taller than a plain Select,
        // and flex-end would then misalign the input *boxes* by that helper's height even though
        // every field's label sits at the same position.
        alignItems: 'flex-start',
        gap: 2.5,
        borderBottom: 1,
        borderColor: 'divider',
      }}
    >
      {fields.map((field) => {
        if (field.kind === 'select') {
          // A URL value parseAuditQuery dropped (unknown/invalid) isn't in `field.options` and
          // isn't applied to the query either — render it as ALL instead of a blank, out-of-range
          // Select. Safe generically: a value that *is* applied but narrowed out of a dependent
          // list (e.g. an action from another entity type) is appended to `options` by the
          // caller, so it never falls into this branch.
          const rawValue = searchParams.get(field.name) ?? ALL;
          const value = field.options.some((option) => option.value === rawValue)
            ? rawValue
            : (field.defaultValue ?? ALL);
          return (
            <FormControl key={field.name} sx={{ minWidth: 180 }}>
              <InputLabel id={`${field.name}-label`}>{field.label}</InputLabel>
              <Select
                labelId={`${field.name}-label`}
                label={field.label}
                value={value}
                displayEmpty
                onChange={(event) => {
                  const next = event.target.value;
                  const apply = () => {
                    setParam(field.name, next, field.clears);
                  };
                  if (field.discardsUnsaved) guard(apply);
                  else apply();
                }}
              >
                {field.allLabel !== undefined && <MenuItem value={ALL}>{field.allLabel}</MenuItem>}
                {field.options.map((option) => (
                  <MenuItem key={option.value} value={option.value}>
                    {option.label}
                  </MenuItem>
                ))}
              </Select>
            </FormControl>
          );
        }
        if (field.kind === 'search') {
          return (
            <SearchField
              key={field.name}
              field={field}
              current={searchParams.get(field.name) ?? ''}
              onCommit={(value) => {
                setParam(field.name, value, field.clears);
              }}
            />
          );
        }
        if (field.kind === 'date') {
          const current = searchParams.get(field.name) ?? '';
          const value = isCalendarDate(current) ? current : '';
          return (
            <TextField
              // Uncontrolled; keyed on the URL value so "Clear filters" and chip removal reset it.
              key={`${field.name}:${value}:${remounts[field.name] ?? 0}`}
              type="date"
              label={field.label}
              sx={{ width: 180 }}
              defaultValue={value}
              slotProps={{ inputLabel: { shrink: true } }}
              onBlur={(event) => {
                commitDate(field, event.target.value, value, setParam);
              }}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                if (!(event.target instanceof HTMLInputElement)) return;
                event.preventDefault();
                commitDate(field, event.target.value, value, setParam);
              }}
            />
          );
        }
        const current = searchParams.get(field.name) ?? '';
        return (
          <TextField
            // Uncontrolled; keyed on the URL value so "Clear filters" and chip removal reset it.
            key={`${field.name}:${current}:${remounts[field.name] ?? 0}`}
            type="datetime-local"
            label={field.label}
            sx={{ width: 210 }}
            defaultValue={toLocalInput(current)}
            helperText={zoneHelperText}
            onBlur={(event) => {
              commitDatetime(field, event.target.value, current, setParam);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter') return;
              // KeyboardEvent's `target` isn't narrowed to the input the way FocusEvent's is;
              // this checks at runtime instead of asserting the type away.
              if (!(event.target instanceof HTMLInputElement)) return;
              event.preventDefault();
              commitDatetime(field, event.target.value, current, setParam);
            }}
          />
        );
      })}
      {children}
      {chips.map((chip) => (
        <Chip
          key={chip.removeParam}
          label={chip.label}
          onDelete={() => {
            removeChip(chip.removeParam);
          }}
          onClick={() => {
            removeChip(chip.removeParam);
          }}
          sx={{ alignSelf: 'center' }}
        />
      ))}
      {(fields.length > 0 || chips.length > 0 || Boolean(children)) && (
        <Link
          ref={clearFiltersRef}
          component={NextLink}
          href={clearQuery ? `${pathname}?${clearQuery}` : pathname}
          sx={{ alignSelf: 'center', fontSize: '0.75rem', fontWeight: 700 }}
        >
          Clear filters
          <LinkPendingIndicator />
        </Link>
      )}
      <Typography
        variant="caption"
        role="status"
        sx={{ color: 'text.secondary', ml: 'auto', alignSelf: 'center' }}
      >
        {resultLabel}
      </Typography>
    </Box>
  );
}
