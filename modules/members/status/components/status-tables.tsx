import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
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
import type { QueuedStatusRequest, StatusRequest } from '../status-contract';
import { statusChangesHref } from '../status-query';
import { statusKindLabel } from '../status-rules';

interface People {
  /** Names who an id is: the platform names nobody (MG-22). */
  person: (id: string) => string;
  timeZone: string;
}

/** Status changes of many members, the oldest first. A member's own tab holds the decision. */
export function StatusQueueTable({
  requests,
  person,
  timeZone,
}: People & { requests: readonly QueuedStatusRequest[] }) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Status changes table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Status changes" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Member</TableCell>
            <TableCell>Member number</TableCell>
            <TableCell>What is asked</TableCell>
            <TableCell>Member is now</TableCell>
            <TableCell>Asked by</TableCell>
            <TableCell>Asked on</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {requests.map((request) => (
            <TableRow key={request.id}>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>
                <Link
                  component={NextLink}
                  href={statusChangesHref(request.memberId)}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  {request.displayName}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell sx={{ fontFamily: 'monospace' }}>{request.memberNumber ?? '—'}</TableCell>
              <TableCell>{statusKindLabel(request.kind)}</TableCell>
              <TableCell>
                <StatusChip value={request.memberStatus} />
              </TableCell>
              <TableCell>{person(request.requestedBy)}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatInstant(request.requestedAt, timeZone).date}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

function Beneath({ children }: { children: ReactNode }) {
  return (
    <Box component="span" sx={{ display: 'block', color: 'text.secondary' }}>
      {children}
    </Box>
  );
}

/** One member's status changes, the newest first, with why each was asked for and refused. */
export function MemberStatusChangesTable({
  requests,
  person,
  timeZone,
}: People & { requests: readonly StatusRequest[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Status changes table">
      <Table aria-label="Status changes" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>What was asked</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Asked by</TableCell>
            <TableCell>Closed by</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {requests.map((request) => (
            <TableRow key={request.id}>
              <TableCell sx={{ overflowWrap: 'anywhere', maxWidth: 360 }}>
                {statusKindLabel(request.kind)}
                <Beneath>{request.reason}</Beneath>
              </TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere', maxWidth: 280 }}>
                <StatusChip value={request.status} />
                {request.decisionReason && <Beneath>{request.decisionReason}</Beneath>}
              </TableCell>
              <TableCell>
                {person(request.requestedBy)}
                <Beneath>{formatInstant(request.requestedAt, timeZone).date}</Beneath>
              </TableCell>
              <TableCell>
                {request.decidedBy && request.decidedAt ? (
                  <>
                    {person(request.decidedBy)}
                    <Beneath>{formatInstant(request.decidedAt, timeZone).date}</Beneath>
                  </>
                ) : (
                  '—'
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
