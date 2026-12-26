import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatInstant } from '@/lib/format';
import type { MemberImport } from '../import-contract';
import { importHref } from '../import-query';
import { findingText, linesText, type ImportFinding } from '../import-report';
import { importStatus } from '../import-rules';

export const ImportStatusChip = ({ status }: { status: string }) => (
  <StatusChip value={status} {...importStatus(status)} />
);

/** Every import, the newest first. */
export function ImportsTable({
  imports,
  person,
  timeZone,
}: {
  imports: readonly MemberImport[];
  /** Names who an id is: the platform names nobody (MG-22). */
  person: (id: string) => string;
  timeZone: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Imports table">
      <Table aria-label="Imports" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Uploaded</TableCell>
            <TableCell>Status</TableCell>
            <TableCell align="right">Members</TableCell>
            <TableCell align="right">Errors</TableCell>
            <TableCell align="right">Warnings</TableCell>
            <TableCell>Uploaded by</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {imports.map((each) => {
            const at = formatInstant(each.proposedAt, timeZone);
            const count = (value: number) =>
              each.status === 'VALIDATING' ? '—' : value.toLocaleString('en');
            return (
              <TableRow key={each.id}>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  <Link
                    component={NextLink}
                    href={importHref(each.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {`${at.date} · ${at.time}`}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell>
                  <ImportStatusChip status={each.status} />
                </TableCell>
                <TableCell align="right">{count(each.memberCount)}</TableCell>
                <TableCell align="right">{count(each.errorCount)}</TableCell>
                <TableCell align="right">{count(each.warningCount)}</TableCell>
                <TableCell>{person(each.proposedBy)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/** What the check found, one row for each kind. */
export function FindingsTable({
  label,
  findings,
}: {
  label: string;
  findings: readonly ImportFinding[];
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${label} table`}>
      <Table aria-label={label} sx={{ minWidth: 640 }}>
        <TableHead>
          <TableRow>
            <TableCell>What was found</TableCell>
            <TableCell>Column</TableCell>
            <TableCell align="right">How many</TableCell>
            <TableCell>Lines</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {findings.map(({ code, column, lines }) => (
            <TableRow key={`${code},${column ?? ''}`}>
              <TableCell>{findingText(code)}</TableCell>
              <TableCell sx={{ fontFamily: 'monospace' }}>{column ?? '—'}</TableCell>
              <TableCell align="right">{lines.length.toLocaleString('en')}</TableCell>
              <TableCell>{linesText(lines)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
