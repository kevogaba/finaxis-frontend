'use client';

import { useState, type SyntheticEvent } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined';
import { exportFailureMessage, exportWindowError } from '../audit-export';

const WEEK_MS = 7 * 86_400_000;
const EXPORT_PATH = '/api/tenant/audit-events/export';

interface AuditExportDialogProps {
  /** The applied filters as the platform names them, From and To excluded (they are the dialog's). */
  filters: Readonly<Record<string, string>>;
  /** The applied filters, in words. */
  filterSummary: readonly string[];
  /** The list's current From and To (ISO instants), when set. */
  occurredFrom?: string;
  occurredTo?: string;
}

/** An ISO instant as a `datetime-local` value in the browser's zone. */
function toLocalInput(instant: number): string {
  const date = new Date(instant);
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** The file name the platform chose (`audit-events-dd-MM-yyyy.csv`), or a fixed one. */
function downloadName(disposition: string | null): string {
  const match = disposition ? /filename="([\w.-]+)"/.exec(disposition) : null;
  return match?.[1] ?? 'audit-events.csv';
}

/**
 * Export the audit trail's current filters as a CSV (BG-20). The file comes through the same-origin
 * handler (tokens stay server-side) as a blob, so a refusal can be read and named here, never a
 * browser error page. From and To are required: the platform allows 31 days and 10,000 events.
 */
export function AuditExportDialog({
  filters,
  filterSummary,
  occurredFrom,
  occurredTo,
}: AuditExportDialogProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="outlined"
        startIcon={<FileDownloadOutlined aria-hidden="true" />}
        onClick={() => {
          setOpen(true);
        }}
      >
        Export CSV
      </Button>
      {/* Mounted only while open: a fresh form, and "now" is read when it opens. */}
      {open && (
        <ExportForm
          filters={filters}
          filterSummary={filterSummary}
          occurredFrom={occurredFrom}
          occurredTo={occurredTo}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

function ExportForm({
  filters,
  filterSummary,
  occurredFrom,
  occurredTo,
  onClose,
}: AuditExportDialogProps & { onClose: () => void }) {
  const [now] = useState(() => Date.now());
  const [from, setFrom] = useState(() =>
    toLocalInput(occurredFrom ? Date.parse(occurredFrom) : now - WEEK_MS),
  );
  const [to, setTo] = useState(() => toLocalInput(occurredTo ? Date.parse(occurredTo) : now));
  // A field the person has not touched exports the applied instant exactly (the list's own filter,
  // seconds and milliseconds included); minute rounding applies only to what they type.
  const [edited, setEdited] = useState({ from: false, to: false });
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const submit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const start = new Date(from);
    // An edited To is the chosen minute's last millisecond, as the list's own To filter stores it.
    const end = new Date(new Date(to).getTime() + 59_999);
    const startIso =
      occurredFrom && !edited.from
        ? occurredFrom
        : Number.isNaN(start.getTime())
          ? ''
          : start.toISOString();
    const endIso =
      occurredTo && !edited.to ? occurredTo : Number.isNaN(end.getTime()) ? '' : end.toISOString();
    const windowError = exportWindowError(startIso, endIso);
    if (windowError) {
      setError(windowError);
      return;
    }
    setError(null);
    setPending(true);
    try {
      const query = new URLSearchParams({
        ...filters,
        occurred_from: startIso,
        occurred_to: endIso,
      });
      const response = await fetch(`${EXPORT_PATH}?${query.toString()}`);
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { code?: string | null } | null;
        setError(exportFailureMessage(response.status, body?.code ?? null));
        return;
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = downloadName(response.headers.get('Content-Disposition'));
      document.body.append(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      onClose();
    } catch {
      setError(exportFailureMessage(502, null));
    } finally {
      setPending(false);
    }
  };

  return (
    <Dialog open onClose={pending ? undefined : onClose} fullWidth maxWidth="xs">
      <Box
        component="form"
        onSubmit={(event: SyntheticEvent<HTMLFormElement>) => void submit(event)}
      >
        <DialogTitle>Export audit events</DialogTitle>
        <DialogContent sx={{ display: 'grid', gap: 3 }}>
          <DialogContentText>
            Downloads the events matching the current filters as a CSV file. Up to 31 days and
            10,000 events per file. Names, addresses and before-and-after values aren&apos;t
            included.
          </DialogContentText>
          {filterSummary.length > 0 && (
            <DialogContentText>Filters: {filterSummary.join(' · ')}</DialogContentText>
          )}
          {error && <Alert severity="error">{error}</Alert>}
          <TextField
            label="From"
            type="datetime-local"
            required
            value={from}
            onChange={(event) => {
              setFrom(event.target.value);
              setEdited((current) => ({ ...current, from: true }));
            }}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            label="To"
            type="datetime-local"
            required
            value={to}
            onChange={(event) => {
              setTo(event.target.value);
              setEdited((current) => ({ ...current, to: true }));
            }}
            slotProps={{ inputLabel: { shrink: true } }}
          />
        </DialogContent>
        <DialogActions disableSpacing sx={{ flexWrap: 'wrap' }}>
          <Button variant="outlined" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" variant="contained" loading={pending}>
            Download CSV
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
