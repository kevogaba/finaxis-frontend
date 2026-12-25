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
import type { ChangeSummary, QueuedChange } from '../change-contract';
import { changeHref } from '../change-query';
import { sectionList } from '../change-rules';

interface People {
  /** Names who an id is: the platform names nobody (MG-22). */
  person: (id: string) => string;
  timeZone: string;
}

const onDay = (iso: string, timeZone: string) => formatInstant(iso, timeZone).date;

/** Changes of many members in one status, the oldest first. */
export function ChangeQueueTable({
  changes,
  person,
  timeZone,
}: People & { changes: readonly QueuedChange[] }) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Changes table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Changes" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Member</TableCell>
            <TableCell>Member number</TableCell>
            <TableCell>What changes</TableCell>
            <TableCell>Proposed by</TableCell>
            <TableCell>Proposed</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {changes.map((change) => (
            <TableRow key={change.id}>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>
                <Link
                  component={NextLink}
                  href={changeHref(change.memberId, change.id)}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  {change.displayName}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell sx={{ fontFamily: 'monospace' }}>{change.memberNumber ?? '—'}</TableCell>
              <TableCell>{sectionList(change.sections)}</TableCell>
              <TableCell>{person(change.proposedBy)}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {onDay(change.proposedAt, timeZone)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/** One member's changes, the newest first. */
export function MemberChangesTable({
  changes,
  person,
  timeZone,
}: People & { changes: readonly ChangeSummary[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Changes table">
      <Table aria-label="Changes" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>What changes</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Proposed by</TableCell>
            <TableCell>Proposed</TableCell>
            <TableCell>Closed by</TableCell>
            <TableCell>Closed</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {changes.map((change) => (
            <TableRow key={change.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={changeHref(change.memberId, change.id)}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  {sectionList(change.sections)}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>
                <StatusChip value={change.status} />
              </TableCell>
              <TableCell>{person(change.proposedBy)}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {onDay(change.proposedAt, timeZone)}
              </TableCell>
              <TableCell>{change.decidedBy ? person(change.decidedBy) : '—'}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {change.decidedAt ? onDay(change.decidedAt, timeZone) : '—'}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
