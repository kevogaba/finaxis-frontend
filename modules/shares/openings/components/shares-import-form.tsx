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
import { formatAmount } from '@/lib/accounting/money';
import { RowProblemsTable } from '@/modules/accounting/opening-balances/components/row-problems-table';
import { importMemberShares, type SharesImportResult } from '../opening-shares-actions';
import type { OpeningShareImport } from '../opening-shares-contract';
import {
  overCapSentence,
  SHARES_CSV_HEADER,
  SHARES_CSV_MAX_FILE_BYTES,
  SHARES_CSV_TOO_LARGE,
  sharesCsvProblem,
  sharesProblemRows,
} from '../opening-shares-csv';
import { openingSharesPath } from '../opening-shares-rules';

const SUBMIT_FAILED =
  "We couldn't confirm this. Try again; it's safe to retry. If it keeps failing, reload the page.";
const UNREADABLE = "This file couldn't be read. Choose it again.";
const TEMPLATE_NAME = 'members-shares-template.csv';

/** The chosen file: its text exactly as read, or what is wrong with it. */
interface Chosen {
  name: string;
  text: string;
  problem: string | null;
  /** One per choice, so a retried load replays and a corrected file is a new request. */
  idempotencyKey: string;
}

async function read(file: File): Promise<Chosen> {
  const chosen = { name: file.name, text: '', idempotencyKey: crypto.randomUUID() };
  if (file.size > SHARES_CSV_MAX_FILE_BYTES) return { ...chosen, problem: SHARES_CSV_TOO_LARGE };
  try {
    const text = await file.text();
    return { ...chosen, text, problem: sharesCsvProblem(text) };
  } catch {
    return { ...chosen, problem: UNREADABLE };
  }
}

function downloadTemplate() {
  const url = URL.createObjectURL(
    new Blob([`${SHARES_CSV_HEADER}\r\n`], { type: 'text/csv;charset=utf-8' }),
  );
  const link = document.createElement('a');
  link.href = url;
  link.download = TEMPLATE_NAME;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const rowsOf = (count: number) => `${String(count)} ${count === 1 ? 'row' : 'rows'}`;

/** What the check found: the rows at fault, or what the batch would total. */
function CheckReport({
  report,
  branchNames,
}: {
  report: OpeningShareImport;
  branchNames: Readonly<Record<string, string>>;
}) {
  if (report.problemCount > 0) {
    return <RowProblemsTable rowLabel="Row" {...sharesProblemRows(report)} />;
  }
  return (
    <Box sx={{ display: 'grid', gap: 3 }}>
      {report.overCapCount > 0 && <Alert severity="warning">{overCapSentence(report)}</Alert>}
      {!report.capChecked && (
        <Alert severity="info">
          Nobody was checked against the most one member may hold, because the regulatory pack
          doesn&apos;t state it yet.
        </Alert>
      )}
      <Box>
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          With this file, members&apos; shares total:
        </Typography>
        <Box component="ul" sx={{ m: 0, mt: 1, pl: 4, display: 'grid', gap: 1 }}>
          {report.totals.map((total) => (
            <Typography key={total.branchId} component="li" variant="body2">
              {`${branchNames[total.branchId] ?? 'Another branch'}: ${formatAmount(
                total.amount,
                total.currencyCode,
              )} for ${String(total.accounts)} ${total.accounts === 1 ? 'account' : 'accounts'}`}
            </Typography>
          ))}
        </Box>
      </Box>
    </Box>
  );
}

interface SharesImportFormProps {
  batchId: string;
  branchNames: Readonly<Record<string, string>>;
  contextOrganisationId: string;
}

/**
 * A file of members' shares: choose it, check it, then load it. The check writes nothing, and only a
 * file that passed it can be loaded. Rows replace what the batch says for the same member and product.
 */
export function SharesImportForm({
  batchId,
  branchNames,
  contextOrganisationId,
}: SharesImportFormProps) {
  const input = useRef<HTMLInputElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  // Only a file that could be loaded: one that is refused is not work to lose.
  useUnsavedChanges(chosen?.problem === null);
  const [reading, setReading] = useState<File | null>(null);
  const latest = useRef<File | null>(null);
  const [state, dispatch, pending] = useActionState<
    (SharesImportResult & { key: string }) | null,
    { formData: FormData; key: string }
  >(async (previous, { formData, key }) => {
    try {
      return { ...(await importMemberShares(previous, formData)), key };
    } catch (caught) {
      // A load's success is the action's redirect, which must keep propagating.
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
  // An answer belongs to the file it judged, so choosing another one clears it.
  const answer = state && !pending && state.key === chosen?.idempotencyKey ? state : null;
  const failure = answer && !answer.ok ? answer : null;
  const report = answer?.ok ? answer.report : undefined;
  const refused = report !== undefined && report.problemCount > 0;
  const message =
    chosen?.problem ??
    failure?.formError ??
    (refused
      ? `${rowsOf(report.problemCount)} can't be loaded, so nothing was loaded. Correct the file and choose it again. If you corrected it here instead, such as by admitting a member, check the file again.`
      : null);

  useEffect(() => {
    if (message !== null) alertRef.current?.focus();
  }, [message, chosen]);

  // The earlier file is dropped at once, so it can't be loaded while its replacement is read, and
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

  const send = (checkOnly: boolean) => {
    if (chosen?.problem !== null) return;
    // The platform keeps a refused load under its key, so a check starts the next one afresh.
    const key = checkOnly ? crypto.randomUUID() : chosen.idempotencyKey;
    if (checkOnly) setChosen({ ...chosen, idempotencyKey: key });
    const formData = new FormData();
    formData.set('idempotencyKey', key);
    formData.set('batchId', batchId);
    formData.set('checkOnly', String(checkOnly));
    formData.set('csv', JSON.stringify(chosen.text));
    formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      dispatch({ formData, key });
    });
  };
  // A load that failed on the way is retried as it was; anything else is checked first.
  const passed = report !== undefined && !refused;
  const [loadTried, setLoadTried] = useState<string | null>(null);
  const loads = passed || (failure !== null && loadTried === chosen?.idempotencyKey);

  return (
    <Box sx={{ display: 'grid', gap: 4 }}>
      {message !== null && (
        <Alert ref={alertRef} tabIndex={-1} severity="error">
          {message}
          {failure?.requestId && ` Reference: ${failure.requestId}`}
        </Alert>
      )}
      {passed && (
        <Alert severity="success" role="status">
          {`${rowsOf(report.rowCount)} can be loaded. Nothing has been loaded yet.`}
        </Alert>
      )}
      {report && <CheckReport report={report} branchNames={branchNames} />}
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
          {chosen?.name ?? (reading ? `Reading ${reading.name}…` : 'No file chosen.')}
        </Typography>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 3 }}>
        <Button startIcon={<FileDownloadOutlined />} onClick={downloadTemplate}>
          Download template
        </Button>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
          <Button
            component={NextLink}
            href={openingSharesPath(batchId)}
            variant="outlined"
            dropsChanges
          >
            Leave without loading
          </Button>
          {chosen?.problem === null && (
            <Button
              variant="contained"
              loading={pending}
              onClick={() => {
                if (loads) setLoadTried(chosen.idempotencyKey);
                send(!loads);
              }}
            >
              {loads ? "Load members' shares" : 'Check file'}
            </Button>
          )}
        </Box>
      </Box>
    </Box>
  );
}
