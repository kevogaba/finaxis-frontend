import type { ReactNode } from 'react';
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
import { formatBusinessDate, shortId } from '@/lib/format';
import type { MemberRecord } from '../../record/member-record-contract';
import type { DataRequest, ExpiredRecord } from '../request-contract';
import { DATA_REQUESTS_PATH, kindLabel } from '../request-rules';

type Members = ReadonlyMap<string, MemberRecord>;

/** Open is work to do here, not a good state; and late work is said. */
export const RequestStatus = ({ status, overdue }: Pick<DataRequest, 'status' | 'overdue'>) =>
  overdue ? (
    <StatusChip value="OVERDUE" tone="error" />
  ) : (
    <StatusChip value={status} tone={status === 'OPEN' ? 'warning' : undefined} />
  );

/** The member's name and number, or their id for a reader who can't view them (MG-14). */
export function MemberReference({ id, members }: { id: string; members: Members }) {
  const member = members.get(id);
  if (!member) return <>{`Member ${shortId(id)}`}</>;
  return (
    <Link component={NextLink} href={`/members/${id}`}>
      {member.memberNumber ? `${member.displayName} (${member.memberNumber})` : member.displayName}
      <LinkPendingIndicator />
    </Link>
  );
}

function ListTable({
  label,
  heads,
  children,
}: {
  label: string;
  heads: readonly string[];
  children: ReactNode;
}) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label={`${label} table`}
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label={label} sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            {heads.map((head) => (
              <TableCell key={head}>{head}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>{children}</TableBody>
      </Table>
    </TableContainer>
  );
}

/** The requests, the nearest due date first. */
export function RequestTable({
  requests,
  members,
}: {
  requests: readonly DataRequest[];
  members: Members;
}) {
  return (
    <ListTable
      label="Data requests"
      heads={['What they ask for', 'Member', 'Status', 'Received', 'Due']}
    >
      {requests.map((request) => (
        <TableRow key={request.id}>
          <TableCell>
            <Link
              component={NextLink}
              href={`${DATA_REQUESTS_PATH}/${request.id}`}
              variant="body2"
              sx={{ fontWeight: 700 }}
            >
              {kindLabel(request.kind)}
              <LinkPendingIndicator />
            </Link>
          </TableCell>
          <TableCell>
            <MemberReference id={request.memberId} members={members} />
          </TableCell>
          <TableCell>
            <RequestStatus status={request.status} overdue={request.overdue} />
          </TableCell>
          <TableCell>{formatBusinessDate(request.receivedOn, 'short')}</TableCell>
          <TableCell>
            {request.dueOn ? formatBusinessDate(request.dueOn, 'short') : 'No date'}
          </TableCell>
        </TableRow>
      ))}
    </ListTable>
  );
}

/** Records kept past their time. Each needs a request and a second person before it is erased. */
export function ExpiredRecordTable({
  records,
  members,
  canRecord,
}: {
  records: readonly ExpiredRecord[];
  members: Members;
  /** Whether the reader can record the request. */
  canRecord: boolean;
}) {
  return (
    <ListTable label="Records to erase" heads={['Member', 'Status', 'Closed on', 'Erasure']}>
      {records.map((record) => (
        <TableRow key={record.memberId}>
          <TableCell>
            <MemberReference id={record.memberId} members={members} />
          </TableCell>
          <TableCell>
            <StatusChip value={record.status} />
          </TableCell>
          <TableCell>{formatBusinessDate(record.closedOn, 'short')}</TableCell>
          <TableCell>
            {canRecord && members.has(record.memberId) ? (
              <Link
                component={NextLink}
                href={`/members/${record.memberId}/data-requests/new?kind=ERASURE`}
                aria-label={`Record an erasure request for ${members.get(record.memberId)?.displayName ?? ''}`}
              >
                Record a request
              </Link>
            ) : (
              '—'
            )}
          </TableCell>
        </TableRow>
      ))}
    </ListTable>
  );
}
