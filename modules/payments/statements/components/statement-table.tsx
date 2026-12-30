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
import type { Statement } from '../statement-contract';
import {
  STATEMENT_STATUS_LABELS,
  STATEMENT_TONES,
  periodOf,
  statementPath,
} from '../statement-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;
const counted = (count: number | null) => (count === null ? '—' : count.toLocaleString('en'));

/** The statements that were imported, the newest first. */
export function StatementTable({
  statements,
  accountName,
  timeZone,
}: {
  statements: readonly Statement[];
  accountName: (accountId: string) => string;
  timeZone: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Imported statements table">
      <Table aria-label="Imported statements" sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>Imported</TableCell>
            <TableCell>Account</TableCell>
            <TableCell>Days</TableCell>
            <TableCell sx={NUMERIC}>Lines</TableCell>
            <TableCell sx={NUMERIC}>New</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {statements.map((statement) => {
            const { date, time } = formatInstant(statement.uploadedAt, timeZone);
            return (
              <TableRow key={statement.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={statementPath(statement.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {`${date} · ${time}`}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell>{accountName(statement.accountId)}</TableCell>
                <TableCell>{periodOf(statement)}</TableCell>
                <TableCell sx={NUMERIC}>{counted(statement.lineCount)}</TableCell>
                <TableCell sx={NUMERIC}>{counted(statement.newLineCount)}</TableCell>
                <TableCell>
                  <StatusChip
                    value={statement.status}
                    label={STATEMENT_STATUS_LABELS[statement.status]}
                    tone={STATEMENT_TONES[statement.status]}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
