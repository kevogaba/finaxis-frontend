import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { StatusChip } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import type { ProblemView } from '@/lib/api/problem';
import type { PageMetadata } from '@/lib/api/wire';
import { formatInstant } from '@/lib/format';
import { REQUEST_STATUSES, type RequestStatus, type ShareRequest } from '../request-contract';
import { REQUEST_STATUS_LABELS, SCOPED_REQUESTS_NOTE } from '../request-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

function Beneath({ children }: { children: ReactNode }) {
  return (
    <Box component="span" sx={{ display: 'block', color: 'text.secondary' }}>
      {children}
    </Box>
  );
}

export interface RequestRow {
  request: ShareRequest;
  href: string;
  accountNumber: string;
  /** Whose account it is. */
  member: string;
  /** What this kind of request also says, one for each of `columns`. */
  cells: readonly ReactNode[];
}

interface ShareRequestListProps {
  /** e.g. `Transfers`, the table's name. */
  title: string;
  /** Lower case, for the empty state: "No transfer is waiting for a decision." */
  one: string;
  accountHeading: string;
  columns: readonly { label: string; numeric?: boolean }[];
  rows: readonly RequestRow[];
  page: { ok: true; page: PageMetadata } | { ok: false; problem: ProblemView };
  status: RequestStatus;
  scoped: boolean;
  person: (id: string) => string;
  timeZone: string;
}

const EMPTY: Record<RequestStatus, string> = {
  PENDING: 'is waiting for a decision',
  APPROVED: 'was approved yet',
  REJECTED: 'was rejected',
  WITHDRAWN: 'was withdrawn',
};

/** One page of one kind of request, those to decide first. Its record holds the decision. */
export function ShareRequestList({
  title,
  one,
  accountHeading,
  columns,
  rows,
  page,
  status,
  scoped,
  person,
  timeZone,
}: ShareRequestListProps) {
  const total = page.ok ? page.page.totalItems : 0;
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={page.ok ? `${String(total)} ${total === 1 ? 'request' : 'requests'}` : ''}
          fields={[
            {
              kind: 'select',
              name: 'status',
              label: 'Status',
              allLabel: REQUEST_STATUS_LABELS.PENDING,
              options: REQUEST_STATUSES.filter((value) => value !== 'PENDING').map((value) => ({
                value,
                label: REQUEST_STATUS_LABELS[value],
              })),
            },
          ]}
        />
        <ListNavigationProgress />
        {scoped && (
          <Box sx={{ px: 4, py: 3 }}>
            <Alert severity="info" role="note">
              {SCOPED_REQUESTS_NOTE}
            </Alert>
          </Box>
        )}
        <ListBusyRegion>
          {!page.ok ? (
            <ErrorState problem={page.problem} />
          ) : rows.length === 0 ? (
            <EmptyState
              title={`No ${title.toLowerCase()}`}
              description={`No ${one} ${EMPTY[status]}.`}
            />
          ) : (
            <TableContainer
              tabIndex={0}
              role="region"
              aria-label={`${title} table`}
              sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
            >
              <Table stickyHeader aria-label={title} sx={{ minWidth: 760 }}>
                <TableHead>
                  <TableRow>
                    <TableCell>{accountHeading}</TableCell>
                    {columns.map(({ label, numeric }) => (
                      <TableCell key={label} sx={numeric ? NUMERIC : undefined}>
                        {label}
                      </TableCell>
                    ))}
                    <TableCell>Asked by</TableCell>
                    <TableCell>Status</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {rows.map(({ request, href, accountNumber, member, cells }) => (
                    <TableRow key={request.id}>
                      <TableCell sx={{ overflowWrap: 'anywhere' }}>
                        <Link
                          component={NextLink}
                          href={href}
                          variant="body2"
                          sx={{ fontWeight: 700 }}
                        >
                          {accountNumber}
                          <LinkPendingIndicator />
                        </Link>
                        <Beneath>{member}</Beneath>
                      </TableCell>
                      {columns.map(({ label, numeric }, index) => (
                        <TableCell
                          key={label}
                          sx={numeric ? NUMERIC : { overflowWrap: 'anywhere' }}
                        >
                          {cells[index]}
                        </TableCell>
                      ))}
                      <TableCell>
                        {person(request.askedBy)}
                        <Beneath>{formatInstant(request.askedAt, timeZone).date}</Beneath>
                      </TableCell>
                      <TableCell>
                        <StatusChip value={request.status} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
          {page.ok && <TablePaginationBar page={page.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}
