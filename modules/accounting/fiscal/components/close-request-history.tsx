import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { formatInstant } from '@/lib/format';
import type { PageMetadata } from '@/lib/api/wire';
import type { CloseRequest } from '../fiscal-contract';
import { CLOSE_REQUEST_STATUSES, closeRequestTone, labelFor } from '../../reference-data';
import { requesterLabel } from './request-people';

interface CloseRequestHistoryProps {
  /** One page of the period's close requests, newest first. */
  requests: readonly CloseRequest[];
  page: PageMetadata;
  callerId: string | null;
  timeZone: string;
  /** The names of those who asked and decided, by id. */
  names: ReadonlyMap<string, string>;
}

const DASH = '—';

function instantLabel(iso: string | null, timeZone: string): string {
  if (iso === null) return DASH;
  const { date, time } = formatInstant(iso, timeZone);
  return `${date}, ${time}`;
}

/**
 * The period's close-request history (its own page, R2). Server-rendered: people are named by R4
 * and datetimes are formatted in the organisation's zone. An undecided row shows dashes.
 */
export function CloseRequestHistory({
  requests,
  page,
  callerId,
  timeZone,
  names,
}: CloseRequestHistoryProps) {
  return (
    <SectionCard title="Close requests">
      {requests.length === 0 ? (
        <Box sx={{ px: 4.5, py: 4.5 }}>
          <Typography sx={{ color: 'text.secondary' }}>No close requests yet.</Typography>
        </Box>
      ) : (
        <>
          <TableContainer
            tabIndex={0}
            role="region"
            aria-label="Close requests table"
            sx={{ minHeight: 120 }}
          >
            <Table aria-label="Close requests" sx={{ minWidth: 880 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Requested</TableCell>
                  <TableCell>Requested by</TableCell>
                  <TableCell>Reason</TableCell>
                  <TableCell>Status</TableCell>
                  <TableCell>Decided by</TableCell>
                  <TableCell>Decided</TableCell>
                  <TableCell>Decision reason</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {requests.map((request) => (
                  <TableRow key={request.id}>
                    <TableCell>{instantLabel(request.requestedAt, timeZone)}</TableCell>
                    <TableCell>{requesterLabel(request.requestedBy, callerId, names)}</TableCell>
                    <TableCell sx={{ overflowWrap: 'anywhere', maxWidth: 280 }}>
                      {request.requestReason}
                    </TableCell>
                    <TableCell>
                      <StatusChip
                        value={request.status}
                        label={labelFor(CLOSE_REQUEST_STATUSES, request.status)}
                        tone={closeRequestTone(request.status)}
                      />
                    </TableCell>
                    <TableCell>
                      {request.decidedBy === null
                        ? DASH
                        : requesterLabel(request.decidedBy, callerId, names)}
                    </TableCell>
                    <TableCell>{instantLabel(request.decidedAt, timeZone)}</TableCell>
                    <TableCell sx={{ overflowWrap: 'anywhere', maxWidth: 280 }}>
                      {request.decisionReason ?? DASH}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          <TablePaginationBar page={page} />
        </>
      )}
    </SectionCard>
  );
}
