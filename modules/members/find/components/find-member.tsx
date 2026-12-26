'use client';

import { startTransition, useRef, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import LinearProgress from '@mui/material/LinearProgress';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { PaginationControls } from '@/components/context/pagination-controls';
import { EmptyState } from '@/components/data-display/empty-state';
import { PageStack } from '@/components/data-display/page-stack';
import { PhoneField } from '@/components/data-display/phone-field';
import { SectionCard } from '@/components/data-display/section-card';
import type { PageMetadata } from '@/lib/api/wire';
import { identifierTypeLabel } from '../../record/member-record-rules';
import { MemberDirectoryTable } from '../../register/components/member-directory-table';
import { countLabel, MEMBERS, SCOPED_MEMBERS_NOTE } from '../../register/member-rules';
import { searchMembers, type SearchOutcome } from '../search-actions';
import {
  IDENTIFIER_TYPES,
  SEARCH_BY,
  searchFormSchema,
  type SearchFormValues,
} from '../search-criterion';

const BY_LABELS: Record<SearchFormValues['by'], string> = {
  name: 'Name',
  number: 'Member number',
  identifier: 'Identity number or contact',
};

function valueHelp({ by, identifierType }: Pick<SearchFormValues, 'by' | 'identifierType'>) {
  if (by === 'name') return 'Any part of the name, at least 3 characters.';
  if (by === 'number') return 'The whole number, as it was issued.';
  if (identifierType === 'PHONE') return 'The whole number.';
  if (identifierType === 'EMAIL') return 'The whole address.';
  return 'The whole number. Spaces and capitals make no difference.';
}

/** Read out when a search ends, and when its page changes. */
function foundLabel(page: PageMetadata): string {
  const count = `${countLabel(page.totalItems, MEMBERS, false)} found`;
  return page.totalPages > 1
    ? `${count}, page ${String(page.number + 1)} of ${String(page.totalPages)}`
    : count;
}

interface Found {
  /** The search it answers, which its other pages repeat. */
  values: SearchFormValues;
  page: Extract<SearchOutcome, { kind: 'found' }>;
}

interface FindMemberProps {
  /** The institution the page was opened for: a search is refused once another is selected. */
  contextOrganisationId: string;
  /** The reader sees only some branches' members (BG-03). */
  scoped: boolean;
  /** The institution's country, or `''`: a local phone number is read in it. */
  country: string;
  /** Where a result leads instead of to the member's record: an address their id is added to. */
  hrefBase?: string;
}

/**
 * Finds a member by one criterion. What is typed stays in this component: never in the URL, the
 * browser's history or its saved entries (design D3), so a reload starts again.
 */
export function FindMember({ contextOrganisationId, scoped, country, hrefBase }: FindMemberProps) {
  const { control, handleSubmit, setError, setValue, clearErrors } = useForm<SearchFormValues>({
    resolver: zodResolver(searchFormSchema),
    defaultValues: { by: 'name', identifierType: 'NATIONAL_ID', value: '' },
    // On Search only: an error line on blur would move the button under the pointer.
    reValidateMode: 'onSubmit',
  });
  const by = useWatch({ control, name: 'by' });
  const identifierType = useWatch({ control, name: 'identifierType' });
  const [found, setFound] = useState<Found | null>(null);
  /** Why the latest request failed: above the form for a search, with the results for a page. */
  const [problem, setProblem] = useState<string | null>(null);
  /** The latest request is running. One the person has since changed doesn't count. */
  const [running, setRunning] = useState(false);
  /** Counts searches and changes: an answer is shown only while its own count is the latest. */
  const latest = useRef(0);

  /** The form no longer says what the answer is for, nor what a running search will bring. */
  const changed = () => {
    latest.current += 1;
    setFound(null);
    setProblem(null);
    setRunning(false);
    clearErrors();
  };

  /** `shown` is the page on screen when another page of it is asked for: it stays if that fails. */
  const run = (values: SearchFormValues, page: number, shown: Found | null) => {
    latest.current += 1;
    const own = latest.current;
    setRunning(true);
    startTransition(async () => {
      let outcome: SearchOutcome;
      try {
        outcome = await searchMembers(contextOrganisationId, values, page);
      } catch (caught) {
        unstable_rethrow(caught);
        outcome = {
          kind: 'refused',
          field: null,
          message: "We couldn't reach the platform. Check your connection and search again.",
        };
      }
      if (own !== latest.current) return;
      setRunning(false);
      if (outcome.kind === 'found') {
        setFound({ values, page: outcome });
        setProblem(null);
        return;
      }
      setFound(shown);
      if (outcome.field === 'value' && shown === null) {
        setProblem(null);
        setError('value', { type: 'server', message: outcome.message }, { shouldFocus: true });
      } else {
        setProblem(outcome.message);
      }
    });
  };

  const results = found?.page;
  const label = by === 'identifier' ? identifierTypeLabel(identifierType) : BY_LABELS[by];

  return (
    <PageStack>
      <Paper>
        <Box
          component="form"
          noValidate
          autoComplete="off"
          onSubmit={(event) => {
            void handleSubmit((values) => {
              run(values, 0, null);
            })(event);
          }}
          sx={{ p: 4.5, maxWidth: 640, display: 'grid', gap: 4 }}
        >
          {problem !== null && !results && <Alert severity="error">{problem}</Alert>}
          <Controller
            name="by"
            control={control}
            render={({ field }) => (
              <TextField
                select
                label="Search by"
                value={field.value}
                onChange={(event) => {
                  field.onChange(event);
                  // A name is not a number: nothing typed is carried into another kind of search.
                  setValue('value', '');
                  changed();
                }}
                inputRef={field.ref}
              >
                {SEARCH_BY.map((value) => (
                  <MenuItem key={value} value={value}>
                    {BY_LABELS[value]}
                  </MenuItem>
                ))}
              </TextField>
            )}
          />
          {by === 'identifier' && (
            <Controller
              name="identifierType"
              control={control}
              render={({ field }) => (
                <TextField
                  select
                  label="Type"
                  value={field.value}
                  onChange={(event) => {
                    field.onChange(event);
                    setValue('value', '');
                    changed();
                  }}
                  inputRef={field.ref}
                >
                  {IDENTIFIER_TYPES.map((value) => (
                    <MenuItem key={value} value={value}>
                      {identifierTypeLabel(value)}
                    </MenuItem>
                  ))}
                </TextField>
              )}
            />
          )}
          <Controller
            name="value"
            control={control}
            render={({ field, fieldState }) => {
              // No `name`: a submit before the page is interactive would put it in the address.
              const shared = {
                label,
                required: true,
                value: field.value,
                inputRef: field.ref,
                error: Boolean(fieldState.error),
                helperText: fieldState.error?.message ?? valueHelp({ by, identifierType }),
              };
              const enter = (value: string) => {
                field.onChange(value);
                changed();
              };
              return by === 'identifier' && identifierType === 'PHONE' ? (
                <PhoneField {...shared} country={country} onChange={enter} />
              ) : (
                <TextField
                  {...shared}
                  onChange={(event) => {
                    enter(event.target.value);
                  }}
                  slotProps={{ htmlInput: { spellCheck: false, autoCapitalize: 'none' } }}
                />
              );
            }}
          />
          {by === 'identifier' && (
            <Alert severity="info" role="note">
              This search is recorded in the audit trail: who searched, the type and how many
              members matched, never the number itself.
            </Alert>
          )}
          {scoped && (
            <Alert severity="info" role="note">
              {SCOPED_MEMBERS_NOTE}
            </Alert>
          )}
          <Box sx={{ display: 'flex', justifyContent: 'flex-end' }}>
            <Button type="submit" variant="contained" loading={running}>
              Search
            </Button>
          </Box>
        </Box>
      </Paper>
      <Typography role="status" className="sr-only">
        {results && foundLabel(results.page)}
      </Typography>
      {found && results && (
        <SectionCard
          title="Results"
          description={countLabel(results.page.totalItems, MEMBERS, scoped)}
        >
          {problem !== null && (
            <Alert severity="error" sx={{ mx: 4, my: 3 }}>
              {problem}
            </Alert>
          )}
          {running && (
            <LinearProgress
              aria-label="Loading results"
              sx={{ position: 'absolute', top: 0, left: 0, right: 0 }}
            />
          )}
          {results.members.length === 0 ? (
            <EmptyState
              title="No member found"
              description="Check the spelling, or search another way."
            />
          ) : (
            <MemberDirectoryTable members={results.members} hrefBase={hrefBase} />
          )}
          <PaginationControls
            ariaLabel="Pagination"
            // A second press while a page loads is ignored, so the arrow keeps the keyboard's focus.
            disabled={false}
            page={results.page}
            onPageChange={(page) => {
              if (!running) run(found.values, page, found);
            }}
          />
        </SectionCard>
      )}
    </PageStack>
  );
}
