import type { ReactNode } from 'react';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { formatBusinessDate } from '@/lib/format';
import type { Consent } from '../consent-contract';
import { consentSubject, methodLabel, type ConsentStanding } from '../consent-rules';

function ConsentTable({ label, children }: { label: string; children: ReactNode }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${label} table`}>
      <Table aria-label={label} sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Asked about</TableCell>
            <TableCell>Answer</TableCell>
            <TableCell>How they answered</TableCell>
            <TableCell>Version of the wording</TableCell>
            <TableCell>Recorded</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>{children}</TableBody>
      </Table>
    </TableContainer>
  );
}

function entryCells(entry: Consent | null, at: (instant: string) => string) {
  if (entry === null) {
    return (
      <>
        <TableCell>Not asked</TableCell>
        <TableCell>—</TableCell>
        <TableCell>—</TableCell>
        <TableCell>—</TableCell>
      </>
    );
  }
  return (
    <>
      <TableCell sx={{ fontWeight: 700 }}>{entry.granted ? 'Yes' : 'No'}</TableCell>
      <TableCell>{methodLabel(entry.method)}</TableCell>
      <TableCell sx={{ overflowWrap: 'anywhere' }}>{entry.wording}</TableCell>
      <TableCell>
        {at(entry.recordedAt)}
        {entry.givenOn && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            Given on {formatBusinessDate(entry.givenOn, 'short')}
          </Typography>
        )}
      </TableCell>
    </>
  );
}

/** What the member agrees to now. */
export function ConsentStandingTable({
  standing,
  at,
}: {
  standing: readonly ConsentStanding[];
  at: (instant: string) => string;
}) {
  return (
    <ConsentTable label="Consent now">
      {standing.map((line) => (
        <TableRow key={`${line.purpose} ${line.channel ?? ''}`}>
          <TableCell>{consentSubject(line)}</TableCell>
          {entryCells(line.entry, at)}
        </TableRow>
      ))}
    </ConsentTable>
  );
}

/** Every answer, the newest first. */
export function ConsentHistoryTable({
  entries,
  at,
}: {
  entries: readonly Consent[];
  at: (instant: string) => string;
}) {
  return (
    <ConsentTable label="Every answer">
      {entries.map((entry) => (
        <TableRow key={entry.id}>
          <TableCell>{consentSubject(entry)}</TableCell>
          {entryCells(entry, at)}
        </TableRow>
      ))}
    </ConsentTable>
  );
}
