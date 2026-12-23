import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { formatBusinessDate } from '@/lib/format';
import NextLink from '@/components/navigation/next-link';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import { StatusChip } from '@/components/data-display/status-chip';
import { TruncatedText } from '@/components/data-display/truncated-text';
import type { BusinessCalendarClosure } from '../business-calendar-contract';

/** One closure with its scope and proposer names resolved (or their ids, when unreadable). */
export interface ClosureRow {
  closure: BusinessCalendarClosure;
  scope: string;
  proposer: string;
}

/**
 * The closures by date. Keyboard-scrollable at a narrow width, as the other directories' regions
 * are. The date is the link: the record holds the decision.
 */
export function ClosureDirectoryTable({ rows }: { rows: readonly ClosureRow[] }) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Business calendar closures table"
      sx={{ minHeight: 240 }}
    >
      <Table aria-label="Business calendar closures" sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>Closure date</TableCell>
            <TableCell>Scope</TableCell>
            <TableCell>Reason</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Proposed by</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ closure, scope, proposer }) => (
            <TableRow key={closure.id} hover>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                <Link
                  component={NextLink}
                  href={`/admin/business-calendar/closures/${closure.id}`}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  {formatBusinessDate(closure.closureDate, 'short')}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>
                <TruncatedText value={scope} maxWidth={220} />
              </TableCell>
              <TableCell>
                <TruncatedText value={closure.reason} maxWidth={280} />
              </TableCell>
              <TableCell>
                <StatusChip value={closure.status} />
              </TableCell>
              <TableCell>
                <TruncatedText value={proposer} maxWidth={200} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
