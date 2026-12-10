// Server-only: `rowActions` is a render prop, which can never cross to a Client Component.
import 'server-only';
import { Fragment } from 'react';
import type { ReactNode } from 'react';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TableSortLabel from '@mui/material/TableSortLabel';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import { CountCell } from '@/components/data-display/count-cell';
import { StatusChip } from '@/components/data-display/status-chip';
import { TruncatedText } from '@/components/data-display/truncated-text';
import type { ListSort } from '@/lib/api/list-sort';
import { formatInstant } from '@/lib/format';
import type { BranchSortField, BranchSummary } from '../branch-contract';
import { branchTypeLabel } from '../branch-rules';

const COLUMNS: readonly { field: BranchSortField; label: string }[] = [
  { field: 'branchName', label: 'Branch' },
  { field: 'branchCode', label: 'Code' },
  { field: 'branchType', label: 'Type' },
  { field: 'status', label: 'Status' },
  { field: 'createdAt', label: 'Created' },
];

/** The People column follows Status, ahead of Created; it can't be sorted (BG-15). */
const PEOPLE_AFTER: BranchSortField = 'status';
const PEOPLE_DENIED = "Needs permission to view this branch's assignments";

interface BranchDirectoryTableProps {
  branches: readonly BranchSummary[];
  sort: ListSort<BranchSortField>;
  /** Server Component: this function prop never crosses to the client — keep it that way. */
  sortHref: (field: BranchSortField) => string;
  timeZone: string;
  /** Where a branch's record lives: 08's own by default; layer 17 passes an institution's. */
  basePath?: string;
  /** The Created column's header: the platform labels its UTC times (spec §9). */
  createdLabel?: string;
  /** The name link's cap: 320 px by default. Layer 17's tab passes `min(320px, 60vw)`, so a long
   * name's ellipsis stays inside a 375 px card (10's `NAME_MAX_WIDTH`). */
  nameMaxWidth?: number | string;
  /** A last "Actions" column, a row's own controls (the platform checker's, BG-02). Server
   * Component: this function prop never crosses to the client either. */
  rowActions?: (branch: BranchSummary) => ReactNode;
  /** The People column (BG-15). The approval queue turns it off: a branch awaiting approval has no
   * users yet. */
  showCounts?: boolean;
}

/** The branch directory (spec §10.3): every header is a server-built sort link. */
export function BranchDirectoryTable({
  branches,
  sort,
  sortHref,
  timeZone,
  basePath = '/admin/branches',
  createdLabel = 'Created',
  nameMaxWidth = 320,
  rowActions,
  showCounts = true,
}: BranchDirectoryTableProps) {
  return (
    // Keyboard-scrollable at 375 px, where the 760 px table overflows (as 10's users table and 07's
    // history table). Not "Branches": the table keeps that name, and a landmark and a table sharing
    // it would read twice; no other region on either page that renders this table is named
    // "Branches table".
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Branches table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Branches" sx={{ minWidth: showCounts ? 860 : 760 }}>
        <TableHead>
          <TableRow>
            {COLUMNS.map(({ field, label }) => {
              const active = sort.by === field;
              const direction = active && sort.dir === 'DESC' ? 'desc' : 'asc';
              return (
                <Fragment key={field}>
                  <TableCell sortDirection={active ? direction : false}>
                    <TableSortLabel
                      component={NextLink}
                      href={sortHref(field)}
                      active={active}
                      direction={direction}
                    >
                      {field === 'createdAt' ? createdLabel : label}
                      <LinkPendingIndicator />
                    </TableSortLabel>
                  </TableCell>
                  {showCounts && field === PEOPLE_AFTER && (
                    <TableCell align="right">People</TableCell>
                  )}
                </Fragment>
              );
            })}
            {rowActions && <TableCell>Actions</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {branches.map((branch) => (
            <TableRow key={branch.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`${basePath}/${branch.id}`}
                  variant="body2"
                  noWrap
                  title={branch.branchName}
                  sx={{ display: 'block', maxWidth: nameMaxWidth, fontWeight: 700 }}
                >
                  {branch.branchName}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>
                <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                  {branch.branchCode}
                </Typography>
              </TableCell>
              <TableCell>
                <TruncatedText value={branchTypeLabel(branch.branchType)} maxWidth={180} />
              </TableCell>
              <TableCell>
                <StatusChip value={branch.status} />
              </TableCell>
              {showCounts && (
                <TableCell align="right">
                  <CountCell value={branch.activeUserCount} deniedLabel={PEOPLE_DENIED} />
                </TableCell>
              )}
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatInstant(branch.createdAt, timeZone).date}
              </TableCell>
              {rowActions && <TableCell>{rowActions(branch)}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
