'use client';

import { useRef, useState, useTransition } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useController, type Control } from 'react-hook-form';
import { PaginationControls } from '@/components/context/pagination-controls';
import { humanizeEnum } from '@/components/data-display/status-chip';
import type { PageMetadata } from '@/lib/api/wire';
import { searchMembers, type SearchOutcome } from '../../find/search-actions';
import type { MemberRow } from '../../register/components/member-directory-table';
import { isIndividual } from '../../register/member-rules';
import type { SignatoryFormValues } from '../signatories-schema';

const HELP = 'At least three letters of their name, or their whole member number.';

/** A member number has a digit in it, and a name has none. */
const criterion = (value: string) => ({
  by: /\d/.test(value) ? ('number' as const) : ('name' as const),
  identifierType: 'NATIONAL_ID' as const,
  value,
});

const describe = ({ member, branch }: MemberRow) =>
  [member.memberNumber ?? 'No member number', branch, humanizeEnum(member.status)].join(' · ');

interface Found {
  /** The search it answers, which its other pages repeat: never in the address. */
  values: ReturnType<typeof criterion>;
  people: MemberRow[];
  page: PageMetadata;
}

/** Finds the person who is to sign and chooses them. Only a person can sign for others, so the
 * accounts, groups and companies among the results are left out. */
export function SignatoryFinder({
  control,
  contextOrganisationId,
}: {
  control: Control<SignatoryFormValues>;
  contextOrganisationId: string;
}) {
  const { field, fieldState } = useController({ control, name: 'memberId' });
  const [sought, setSought] = useState('');
  const [found, setFound] = useState<Found | null>(null);
  const [problem, setProblem] = useState<{ message: string; atField: boolean } | null>(null);
  const [searching, startSearch] = useTransition();
  const latest = useRef(0);

  /** `shown` is the page on screen when another page of it is asked for: it stays if that fails. */
  const run = (values: Found['values'], page: number, shown: Found | null) => {
    latest.current += 1;
    const call = latest.current;
    setProblem(null);
    setFound(shown);
    if (shown === null) field.onChange('');
    startSearch(async () => {
      let outcome: SearchOutcome;
      try {
        outcome = await searchMembers(contextOrganisationId, values, page);
      } catch {
        outcome = { kind: 'refused', field: null, message: "We couldn't search. Try again." };
      }
      if (call !== latest.current) return;
      if (outcome.kind === 'refused') {
        setProblem({ message: outcome.message, atField: outcome.field === 'value' });
        return;
      }
      // Nobody stays chosen on a page that is no longer shown.
      field.onChange('');
      setFound({
        values,
        people: outcome.rows.filter(({ member }) => isIndividual(member.memberType)),
        page: outcome.page,
      });
    });
  };
  const search = () => {
    run(criterion(sought), 0, null);
  };

  const fieldError = problem?.atField ? problem.message : fieldState.error?.message;
  return (
    <Box sx={{ display: 'grid', gap: 3 }}>
      <Box sx={{ display: 'flex', gap: 2, alignItems: 'flex-start' }}>
        <TextField
          fullWidth
          label="Find the person"
          required
          value={sought}
          onChange={(event) => {
            setSought(event.target.value);
          }}
          onKeyDown={(event) => {
            // Enter searches: the form is sent by its own button.
            if (event.key !== 'Enter') return;
            event.preventDefault();
            search();
          }}
          inputRef={field.ref}
          error={fieldError !== undefined}
          helperText={fieldError ?? HELP}
          autoComplete="off"
          slotProps={{ htmlInput: { maxLength: 200 } }}
        />
        <Button
          variant="outlined"
          onClick={search}
          loading={searching}
          // Beside the box, not the label above it: the label's line (theme) and its 6px margin.
          sx={{ mt: 'calc(0.75rem * 1.4375 + 6px)' }}
        >
          Search
        </Button>
      </Box>
      {problem && !problem.atField && <Alert severity="error">{problem.message}</Alert>}
      <Box aria-live="polite">
        {found?.people.length === 0 && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {found.page.totalPages > 1
              ? 'Nobody on this page can sign. Look at the other pages.'
              : 'Nobody found. Only a person in this register, or with an application, can sign.'}
          </Typography>
        )}
        {found && found.people.length > 0 && (
          <FormControl>
            <FormLabel id="signatory-found">People found</FormLabel>
            <RadioGroup
              aria-labelledby="signatory-found"
              name="memberId"
              value={field.value}
              onChange={(_event, value) => {
                field.onChange(value);
              }}
            >
              {found.people.map((row) => (
                <FormControlLabel
                  key={row.member.id}
                  value={row.member.id}
                  control={<Radio />}
                  sx={{ my: 1 }}
                  label={
                    <>
                      <Typography component="span" sx={{ display: 'block', fontWeight: 700 }}>
                        {row.member.displayName}
                      </Typography>
                      <Typography
                        component="span"
                        variant="body2"
                        sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}
                      >
                        {describe(row)}
                      </Typography>
                    </>
                  }
                />
              ))}
            </RadioGroup>
          </FormControl>
        )}
        {found && (
          <PaginationControls
            ariaLabel="Pages of people found"
            // A second press while a page loads is ignored, so the arrow keeps the keyboard's focus.
            disabled={false}
            page={found.page}
            onPageChange={(page) => {
              if (!searching) run(found.values, page, found);
            }}
          />
        )}
      </Box>
    </Box>
  );
}
