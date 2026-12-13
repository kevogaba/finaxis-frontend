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
import type { ListSort } from '@/lib/api/list-sort';
import type { RoleSortField, RoleSummary } from '../role-contract';
import { roleTypeLabel } from '../role-rules';

// Type has no sort field in the contract's allow-list, so it is the one plain header (Ruling 3).
const COLUMNS: readonly { field: RoleSortField | null; label: string }[] = [
  { field: 'roleName', label: 'Role' },
  { field: 'roleCode', label: 'Code' },
  { field: null, label: 'Type' },
  { field: 'status', label: 'Status' },
];

// Counts can't be sorted: the platform's allow-list has no count field (BG-15).
const COUNT_LABELS = ['Permissions', 'People'] as const;
const PEOPLE_DENIED = 'Needs permission to view role assignments across the institution';

interface RoleDirectoryTableProps {
  roles: readonly RoleSummary[];
  sort: ListSort<RoleSortField>;
  /** Server Component: this function prop never crosses to the client — keep it that way. */
  sortHref: (field: RoleSortField) => string;
}

/** The role directory (spec §10.4): only what role summaries carry (Ruling 2). Rows carry no
 * hover highlight, since only the name link navigates (Ruling 4). */
export function RoleDirectoryTable({ roles, sort, sortHref }: RoleDirectoryTableProps) {
  return (
    // Keyboard-scrollable at 375 px, where the 800 px table overflows (as the branch table's
    // region). Named "Roles table", not "Roles": a landmark and a table sharing a name read twice.
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Roles table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Roles" sx={{ minWidth: 800 }}>
        <TableHead>
          <TableRow>
            {COLUMNS.map(({ field, label }) => {
              if (field === null) return <TableCell key={label}>{label}</TableCell>;
              const active = sort.by === field;
              const direction = active && sort.dir === 'DESC' ? 'desc' : 'asc';
              return (
                <TableCell key={field} sortDirection={active ? direction : false}>
                  <TableSortLabel
                    component={NextLink}
                    href={sortHref(field)}
                    active={active}
                    direction={direction}
                  >
                    {label}
                    <LinkPendingIndicator />
                  </TableSortLabel>
                </TableCell>
              );
            })}
            {COUNT_LABELS.map((label) => (
              <TableCell key={label} align="right">
                {label}
              </TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {roles.map((role) => (
            <TableRow key={role.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`/admin/roles/${role.id}`}
                  variant="body2"
                  noWrap
                  title={role.roleName}
                  sx={{ display: 'block', maxWidth: 320, fontWeight: 700 }}
                >
                  {role.roleName}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>
                <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                  {role.roleCode}
                </Typography>
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>{roleTypeLabel(role.systemRole)}</TableCell>
              <TableCell>
                <StatusChip value={role.status} />
              </TableCell>
              <TableCell align="right">
                <CountCell value={role.permissionCount} />
              </TableCell>
              <TableCell align="right">
                <CountCell value={role.activeUserCount} deniedLabel={PEOPLE_DENIED} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
