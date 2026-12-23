'use client';

import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined';
import UploadFileOutlined from '@mui/icons-material/UploadFileOutlined';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedChanges } from '@/components/navigation/unsaved-changes';
import { importOpeningLinesAction } from '../opening-actions';
import {
  CSV_TOO_LARGE,
  OPENING_CSV_HEADER,
  OPENING_CSV_MAX_FILE_BYTES,
  openingCsvProblem,
  openingCsvRowCount,
} from '../opening-csv';
import type { OpeningActionResult } from '../opening-failures';
import { rowProblemViews } from '../opening-problems';
import { RowProblemsTable } from './row-problems-table';

const SUBMIT_FAILED =
  "We couldn't confirm this import. Try again; it's safe to retry. If it keeps failing, reload the page.";
const UNREADABLE = "This file couldn't be read. Choose it again.";
const TEMPLATE_NAME = 'opening-balances-template.csv';

/** The chosen file: its text exactly as read, or what is wrong with it. */
interface Chosen {
  name: string;
  text: string;
  problem: string | null;
  /** One per choice, so a retry of the same file replays and a corrected one is a new request. */
  idempotencyKey: string;
}

async function read(file: File): Promise<Chosen> {
  const chosen = { name: file.name, text: '', idempotencyKey: crypto.randomUUID() };
  if (file.size > OPENING_CSV_MAX_FILE_BYTES) return { ...chosen, problem: CSV_TOO_LARGE };
  try {
    const text = await file.text();
    return { ...chosen, text, problem: openingCsvProblem(text) };
  } catch {
    return { ...chosen, problem: UNREADABLE };
  }
}

function downloadTemplate() {
  const url = URL.createObjectURL(
    new Blob([`${OPENING_CSV_HEADER}\r\n`], { type: 'text/csv;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = TEMPLATE_NAME;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const plural = (count: number) => `${String(count)} ${count === 1 ? 'line' : 'lines'}`;

interface OpeningImportFormProps {
  batchId: string;
  /** The version the page showed; importing over a newer one is refused. */
  rowVersion: number;
  /** The lines the import would replace. */
  lineCount: number;
  contextOrganisationId?: string;
}

/**
 * The CSV import: choose a file, see what the browser can already tell about it, then replace every
 * line with it. The platform judges the rows, and its refusals are listed by the row a spreadsheet
 * shows.
 */
export function OpeningImportForm({
  batchId,
  rowVersion,
  lineCount,
  contextOrganisationId,
}: OpeningImportFormProps) {
  const input = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  // Only a file that could be imported: one that is refused is not work to lose.
  useUnsavedChanges(chosen?.problem === null);
  const [reading, setReading] = useState<File | null>(null);
  const latest = useRef<File | null>(null);
  const [state, dispatch, pending] = useActionState<
    (OpeningActionResult & { key: string }) | null,
    { formData: FormData; key: string }
  >(async (previous, { formData, key }) => {
    try {
      return { ...(await importOpeningLinesAction(batchId, previous, formData)), key };
    } catch (caught) {
      // Success is the action's redirect, which must keep propagating.
      unstable_rethrow(caught);
      return {
        ok: false,
        formError: SUBMIT_FAILED,
        fieldErrors: {},
        code: 'network_error',
        requestId: null,
        key,
      };
    }
  }, null);
  // A refusal belongs to the file it judged, so choosing another one clears it.
  const failure =
    state && !state.ok && !pending && state.key === chosen?.idempotencyKey ? state : null;
  const message = chosen?.problem ?? failure?.formError ?? null;

  useEffect(() => {
    if (message !== null) alertRef.current?.focus();
  }, [message, chosen]);

  // The earlier file is dropped at once, so it can't be imported while its replacement is read, and
  // only the last file chosen counts, whichever read ends first.
  const choose = async (file: File) => {
    latest.current = file;
    setChosen(null);
    setReading(file);
    const next = await read(file);
    if (latest.current !== file) return;
    setReading(null);
    setChosen(next);
  };

  const send = () => {
    if (chosen?.problem !== null) return;
    const formData = new FormData();
    formData.set('idempotencyKey', chosen.idempotencyKey);
    formData.set('rowVersion', String(rowVersion));
    formData.set('csv', JSON.stringify(chosen.text));
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      dispatch({ formData, key: chosen.idempotencyKey });
    });
  };

  return (
    <Box sx={{ display: 'grid', gap: 4 }}>
      {lineCount > 0 && (
        <Alert severity="warning">
          {`This draft has ${plural(lineCount)}. Importing a file replaces all of them.`}
        </Alert>
      )}
      {message !== null && (
        <Alert ref={alertRef} tabIndex={-1} severity="error">
          {message}
          {failure?.code === 'accounting.opening_batch_stale' && (
            <>
              {' '}
              <NextLink href={`/accounting/opening-balances/${batchId}`} dropsChanges>
                Open the latest version
              </NextLink>
            </>
          )}
          {failure?.requestId && ` Reference: ${failure.requestId}`}
        </Alert>
      )}
      {failure?.rowProblems && (
        <RowProblemsTable
          rowLabel="Row"
          problems={rowProblemViews(failure.rowProblems)}
          more={failure.rowProblems.more}
        />
      )}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 3 }}>
        <input
          ref={input}
          type="file"
          accept=".csv,text/csv"
          aria-label="CSV file"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Cleared, so choosing the corrected file under the same name counts as a choice.
            event.target.value = '';
            if (file) void choose(file);
          }}
        />
        <Button
          variant="outlined"
          startIcon={<UploadFileOutlined />}
          disabled={pending}
          onClick={() => input.current?.click()}
        >
          {chosen === null ? 'Choose CSV file' : 'Choose another file'}
        </Button>
        <Typography role="status" variant="body2" sx={{ overflowWrap: 'anywhere' }}>
          {chosen === null
            ? reading
              ? `Reading ${reading.name}…`
              : 'No file chosen.'
            : chosen.problem === null
              ? `${chosen.name}: ${plural(openingCsvRowCount(chosen.text))} after the header.`
              : chosen.name}
        </Typography>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 3 }}>
        <Button startIcon={<FileDownloadOutlined />} onClick={downloadTemplate}>
          Download template
        </Button>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
          <Button
            component={NextLink}
            href={`/accounting/opening-balances/${batchId}`}
            variant="outlined"
            dropsChanges
          >
            Leave without importing
          </Button>
          {chosen?.problem === null && (
            <Button variant="contained" loading={pending} onClick={send}>
              {lineCount > 0 ? 'Import and replace lines' : 'Import lines'}
            </Button>
          )}
        </Box>
      </Box>
    </Box>
  );
}
