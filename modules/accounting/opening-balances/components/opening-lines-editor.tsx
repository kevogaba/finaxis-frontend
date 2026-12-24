'use client';

import { startTransition, useActionState, useCallback, useEffect, useRef, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TablePagination from '@mui/material/TablePagination';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddOutlined from '@mui/icons-material/AddOutlined';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedChanges } from '@/components/navigation/unsaved-changes';
import { replaceOpeningLinesAction } from '../opening-actions';
import { OPENING_MAX_LINES, type OpeningLine } from '../opening-contract';
import type { OpeningActionResult } from '../opening-failures';
import {
  blankLine,
  editorLinesFrom,
  editorProblems,
  editorTotals,
  lineInputs,
  type EditorField,
  type EditorLine,
} from '../opening-lines';
import type { OpeningAccountOption, OpeningBranchOption } from '../opening-options';
import { ROW_PROBLEM_MESSAGES } from '../opening-problems';
import { lineFieldId, OpeningLineRow } from './opening-line-row';
import { OpeningTotals } from './opening-totals';
import { RowProblemsTable, type RowProblemEntry } from './row-problems-table';

/** Only this many lines are on the page at once: a batch may hold 2,000. */
const PAGE_LINES = 25;
/** The local problems listed at once, as many as the platform names. */
const LISTED_PROBLEMS = 20;
const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

interface Refusals {
  /** What the platform said, by line key, so that it follows a line that moves. */
  byKey: ReadonlyMap<string, string>;
  more: number;
}
const NO_REFUSALS: Refusals = { byKey: new Map(), more: 0 };

/** A save's form data, and the keys of the lines in it, by the position the platform refuses. */
interface Save {
  formData: FormData;
  keys: readonly string[];
}

interface OpeningLinesEditorProps {
  batchId: string;
  /** The version every line was read under; a save under an older one is refused. */
  rowVersion: number;
  functionalCurrency: string;
  /** Every line of the batch: a save replaces the whole set with what is here. */
  initialLines: readonly OpeningLine[];
  accounts: readonly OpeningAccountOption[];
  accountsTruncated: boolean;
  branches: readonly OpeningBranchOption[];
  contextOrganisationId?: string;
}

/**
 * The table editor for a draft's lines. All the lines are held here and only one page of them is
 * rendered; a save sends all of them under one row version and one idempotency key. The browser's
 * own checks come first, then the platform's, and both are listed with a way to each line.
 */
export function OpeningLinesEditor({
  batchId,
  rowVersion,
  functionalCurrency,
  initialLines,
  accounts,
  accountsTruncated,
  branches,
  contextOrganisationId,
}: OpeningLinesEditorProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const nextKey = useRef(1);
  const [firstLines] = useState<readonly EditorLine[]>(() =>
    initialLines.length === 0
      ? [blankLine('start-1'), { ...blankLine('start-2'), side: 'CREDIT' }]
      : editorLinesFrom(initialLines, functionalCurrency),
  );
  const [lines, setLines] = useState(firstLines);
  // Every edit makes a new array, so an edit that is undone by hand still counts as a change.
  useUnsavedChanges(lines !== firstLines);
  const [page, setPage] = useState(1);
  const [filter, setFilter] = useState('');
  /** The lines the filter matched when it was typed, so that editing one doesn't make it vanish. */
  const [matched, setMatched] = useState<ReadonlySet<string> | null>(null);
  const [checked, setChecked] = useState(false);
  const [refusals, setRefusals] = useState<Refusals>(NO_REFUSALS);
  /** The element to focus once it is on the page (a new object each time, so it repeats). */
  const [focusOn, setFocusOn] = useState<{ id: string } | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  const [state, dispatch, pending] = useActionState<OpeningActionResult | null, Save>(
    async (previous, { formData, keys }) => {
      try {
        const result = await replaceOpeningLinesAction(batchId, previous, formData);
        if (!result.ok && result.rowProblems) {
          const byKey = new Map<string, string>();
          result.rowProblems.rows.forEach(({ row, code }) => {
            const key = keys[row - 1];
            if (key !== undefined) byKey.set(key, ROW_PROBLEM_MESSAGES[code]);
          });
          setRefusals({ byKey, more: result.rowProblems.more });
        }
        return result;
      } catch (caught) {
        // Success is the action's redirect, which must keep propagating.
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
    if (failure) alertRef.current?.focus();
  }, [failure]);
  useEffect(() => {
    if (focusOn) document.getElementById(focusOn.id)?.focus();
  }, [focusOn]);

  const change = useCallback((key: string, values: Partial<EditorLine>) => {
    setLines((now) => now.map((line) => (line.key === key ? { ...line, ...values } : line)));
    // The platform judged the line as it was, so its remark goes with the first change.
    setRefusals((now) => {
      if (!now.byKey.has(key)) return now;
      const byKey = new Map(now.byKey);
      byKey.delete(key);
      return { ...now, byKey };
    });
  }, []);

  const remove = useCallback(
    (key: string) => {
      const index = lines.findIndex((line) => line.key === key);
      const neighbour = lines[index + 1] ?? lines[index - 1];
      setLines((now) => now.filter((line) => line.key !== key));
      setRefusals((now) => {
        const byKey = new Map(now.byKey);
        byKey.delete(key);
        return { ...now, byKey };
      });
      // The button that had focus is gone with its line.
      if (neighbour) setFocusOn({ id: lineFieldId(neighbour.key, 'remove') });
    },
    [lines],
  );

  const problems = checked ? editorProblems(lines, functionalCurrency) : null;
  const totals = editorTotals(lines, functionalCurrency);
  const positions = new Map(lines.map((line, index) => [line.key, index + 1]));
  const shown = matched === null ? lines : lines.filter((line) => matched.has(line.key));
  const pages = Math.max(1, Math.ceil(shown.length / PAGE_LINES));
  const current = Math.min(page, pages);
  const visible = shown.slice((current - 1) * PAGE_LINES, current * PAGE_LINES);

  const clearFilter = () => {
    setFilter('');
    setMatched(null);
  };
  const applyFilter = (text: string) => {
    setFilter(text);
    setPage(1);
    const needle = text.trim().toLowerCase();
    if (needle === '') {
      setMatched(null);
      return;
    }
    const ids = new Set(
      accounts
        .filter((account) => `${account.code} ${account.name}`.toLowerCase().includes(needle))
        .map((account) => account.id),
    );
    setMatched(new Set(lines.filter((line) => ids.has(line.accountId)).map((line) => line.key)));
  };

  const goTo = (key: string, field: EditorField) => {
    clearFilter();
    setPage(Math.ceil((positions.get(key) ?? 1) / PAGE_LINES));
    setFocusOn({ id: lineFieldId(key, field) });
  };

  const add = () => {
    const key = `new-${String(nextKey.current)}`;
    nextKey.current += 1;
    setLines([...lines, blankLine(key)]);
    clearFilter();
    setPage(Math.ceil((lines.length + 1) / PAGE_LINES));
    setFocusOn({ id: lineFieldId(key, 'account') });
  };

  const save = () => {
    setChecked(true);
    setRefusals(NO_REFUSALS);
    const found = editorProblems(lines, functionalCurrency);
    if (found.size > 0) {
      // The list is rendered by this update; its alert takes focus after it.
      setFocusOn({ id: 'opening-line-problems' });
      return;
    }
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    formData.set('rowVersion', String(rowVersion));
    formData.set('lines', JSON.stringify(lineInputs(lines, functionalCurrency)));
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      dispatch({ formData, keys: lines.map((line) => line.key) });
    });
  };

  const goButton = (key: string, field: EditorField) => (
    <Button
      size="small"
      aria-label={`Go to line ${String(positions.get(key) ?? 0)}`}
      onClick={() => {
        goTo(key, field);
      }}
    >
      Go to line
    </Button>
  );
  const localEntries: RowProblemEntry[] = [...(problems ?? [])]
    .slice(0, LISTED_PROBLEMS)
    .map(([key, found]) => ({
      row: positions.get(key) ?? 0,
      message: [found.account, found.amount, found.rate].filter(Boolean).join(' '),
      action: goButton(key, found.account ? 'account' : found.amount ? 'amount' : 'rate'),
    }));
  const refusedEntries: RowProblemEntry[] = [...refusals.byKey].map(([key, message]) => ({
    row: positions.get(key) ?? 0,
    message,
    action: goButton(key, 'account'),
  }));
  const stale = failure?.code === 'accounting.opening_batch_stale';

  return (
    <Paper sx={{ p: { xs: 3, md: 4.5 }, display: 'grid', gap: 4 }}>
      {failure && !pending && (
        <Alert ref={alertRef} tabIndex={-1} severity="error">
          {failure.formError}
          {stale && (
            <>
              {' '}
              <NextLink href={`/accounting/opening-balances/${batchId}/lines`} dropsChanges>
                Reload the lines
              </NextLink>
            </>
          )}
          {failure.requestId && ` Reference: ${failure.requestId}`}
        </Alert>
      )}
      {refusedEntries.length > 0 && !pending && (
        <RowProblemsTable rowLabel="Line" problems={refusedEntries} more={refusals.more} />
      )}
      {localEntries.length > 0 && (
        <Box sx={{ display: 'grid', gap: 2 }}>
          <Alert id="opening-line-problems" tabIndex={-1} severity="error">
            Nothing has been saved. Correct these lines, then save again.
          </Alert>
          <RowProblemsTable
            rowLabel="Line"
            problems={localEntries}
            more={(problems?.size ?? 0) - localEntries.length}
          />
        </Box>
      )}
      <OpeningTotals
        debit={totals.debit}
        credit={totals.credit}
        currency={functionalCurrency}
        lineCount={lines.length}
        incomplete={totals.incomplete}
        live
      />
      <Box
        sx={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 3,
        }}
      >
        <TextField
          size="small"
          label="Find an account"
          value={filter}
          onChange={(event) => {
            applyFilter(event.target.value);
          }}
          helperText={
            matched === null
              ? undefined
              : `${String(shown.length)} of ${String(lines.length)} lines match. The totals cover every line.`
          }
          sx={{ width: { xs: '100%', sm: 320 } }}
        />
        <Button
          variant="outlined"
          startIcon={<AddOutlined />}
          onClick={add}
          disabled={pending || lines.length >= OPENING_MAX_LINES}
        >
          Add line
        </Button>
      </Box>
      {accountsTruncated && (
        <Alert severity="info">
          Your chart of accounts is larger than this page can list, so some accounts can&apos;t be
          chosen here.
        </Alert>
      )}
      {/* Inert while saving: what is typed then would not be in the save. */}
      <TableContainer
        tabIndex={0}
        role="region"
        aria-label="Edit opening balance lines table"
        inert={pending}
        // Holds the rows' visually hidden labels, which would otherwise widen the page.
        sx={{ position: 'relative' }}
      >
        <Table
          aria-label="Edit opening balance lines"
          size="small"
          sx={{ minWidth: 960, tableLayout: 'fixed', '& td, & th': { px: 1.5 } }}
        >
          <TableHead>
            <TableRow>
              <TableCell sx={{ width: 44 }}>Line</TableCell>
              <TableCell>Account</TableCell>
              <TableCell sx={{ width: 145 }}>Branch</TableCell>
              <TableCell sx={{ width: 108 }}>Side</TableCell>
              <TableCell sx={{ width: 175 }}>Amount</TableCell>
              <TableCell sx={{ width: 110 }}>Rate</TableCell>
              <TableCell
                sx={{ width: 140, textAlign: 'right' }}
              >{`Value in ${functionalCurrency}`}</TableCell>
              <TableCell sx={{ width: 52 }}>
                <span className="sr-only">Remove</span>
              </TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {visible.map((line) => (
              <OpeningLineRow
                key={line.key}
                line={line}
                number={positions.get(line.key) ?? 0}
                functionalCurrency={functionalCurrency}
                accounts={accounts}
                branches={branches}
                problems={problems?.get(line.key)}
                refusal={refusals.byKey.get(line.key)}
                atMinimum={lines.length <= 1}
                pending={pending}
                onChange={change}
                onRemove={remove}
              />
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      {shown.length === 0 && (
        <Typography variant="body2">No line uses an account like that.</Typography>
      )}
      {pages > 1 && (
        <Box
          sx={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 2,
          }}
        >
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Saving saves every line, not only this page.
          </Typography>
          <TablePagination
            component="nav"
            aria-label="Pages of lines"
            count={shown.length}
            page={current - 1}
            rowsPerPage={PAGE_LINES}
            rowsPerPageOptions={[]}
            showFirstButton
            showLastButton
            onPageChange={(_event, next) => {
              setPage(next + 1);
            }}
          />
        </Box>
      )}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2, justifyContent: 'flex-end' }}>
        <Button
          component={NextLink}
          href={`/accounting/opening-balances/${batchId}`}
          variant="outlined"
          dropsChanges
        >
          Leave without saving
        </Button>
        <Button variant="contained" onClick={save} loading={pending}>
          Save lines
        </Button>
      </Box>
    </Paper>
  );
}
