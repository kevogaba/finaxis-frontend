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
import type { AuthorityLimit } from '../authority-limit-contract';
import { ACT_LABELS, endLabel, formatLimitAmount } from '../authority-limit-rules';

/** One limit with its subject and proposer names resolved (or their ids, when unreadable). */
export interface AuthorityLimitRow {
  limit: AuthorityLimit;
  subject: string;
  proposer: string;
}

interface AuthorityLimitDirectoryTableProps {
  rows: readonly AuthorityLimitRow[];
}

/**
 * The tenant's authority limits, newest first. Keyboard-scrollable at a narrow width, as the other
 * directories' regions are. Only the subject is a link: the record holds the decision.
 */
export function AuthorityLimitDirectoryTable({ rows }: AuthorityLimitDirectoryTableProps) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Authority limits table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Authority limits" sx={{ minWidth: 880 }}>
        <TableHead>
          <TableRow>
            <TableCell>Subject</TableCell>
            <TableCell>Act</TableCell>
            <TableCell align="right">Limit</TableCell>
            <TableCell>From</TableCell>
            <TableCell>To</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Proposed by</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ limit, subject, proposer }) => (
            <TableRow key={limit.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`/admin/authority-limits/${limit.id}`}
                  variant="body2"
                  noWrap
                  title={subject}
                  sx={{ display: 'block', maxWidth: 260, fontWeight: 700 }}
                >
                  {subject}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {ACT_LABELS[limit.operationClass]}
              </TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                {formatLimitAmount(limit.maxAmount, limit.currencyCode)}
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatBusinessDate(limit.effectiveFrom, 'short')}
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{endLabel(limit.effectiveTo)}</TableCell>
              <TableCell>
                <StatusChip value={limit.status} />
              </TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>{proposer}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
