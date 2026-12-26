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
import type { SwitchRequest } from '../switch-request-contract';
import { SWITCH_REQUESTS_PATH } from '../switch-request-rules';

/** Requests to turn a second-person check off, the newest first. The record holds the decision. */
export function SwitchRequestsTable({
  rows,
  timeZone,
}: {
  rows: readonly { request: SwitchRequest; check: string; requester: string }[];
  timeZone: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Requests table">
      <Table aria-label="Requests" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Check to turn off</TableCell>
            <TableCell>Asked by</TableCell>
            <TableCell>Asked on</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ request, check, requester }) => (
            <TableRow key={request.id} hover>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`${SWITCH_REQUESTS_PATH}/${request.id}`}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  {check}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>{requester}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatInstant(request.requestedAt, timeZone).date}
              </TableCell>
              <TableCell>
                <StatusChip value={request.status} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
