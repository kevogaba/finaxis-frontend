import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TableSortLabel from '@mui/material/TableSortLabel';
import Typography from '@mui/material/Typography';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { CountCell } from '@/components/data-display/count-cell';
import { StatusChip } from '@/components/data-display/status-chip';
import { TruncatedText } from '@/components/data-display/truncated-text';
import { initialsOf } from '@/components/shell/initials';
import type { ListSort } from '@/lib/api/list-sort';
import { formatInstant } from '@/lib/format';
import { userStatusLabel } from '@/modules/administration/users/user-rules';
import type { GlobalUserSortField, GlobalUserSummary } from '../global-user-contract';
import { PLATFORM_USERS_HREF } from '../institution-user-query';

/** `null`: not sortable (the count). */
const COLUMNS: readonly { field: GlobalUserSortField | null; label: string; right?: boolean }[] = [
  { field: 'displayName', label: 'User' },
  { field: 'email', label: 'Email' },
  { field: 'userStatus', label: 'Account' },
  { field: null, label: 'Institutions', right: true },
  { field: 'createdAt', label: 'Created (UTC)' },
];

// At most 320 px, and at most 60% of the viewport: at 375 px a long name or email truncates inside
// its cell instead of widening the card.
const NAME_MAX_WIDTH = 'min(320px, 60vw)';

interface GlobalUserDirectoryTableProps {
  users: readonly GlobalUserSummary[];
  sort: ListSort<GlobalUserSortField>;
  /** Server Component: this function prop never crosses to the client — keep it that way. */
  sortHref: (field: GlobalUserSortField) => string;
}

/** The users directory (BG-10, spec §11.3): every account across all institutions, with the
 * number of institutions it belongs to. Every sortable header is a server-built sort link, and
 * only the name links to the record. */
export function GlobalUserDirectoryTable({ users, sort, sortHref }: GlobalUserDirectoryTableProps) {
  return (
    // Keyboard-scrollable at 375 px, where the 800 px table overflows. Not "Users": the table keeps
    // that name, and a landmark and a table sharing it would read twice.
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Users table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Users" sx={{ minWidth: 800 }}>
        <TableHead>
          <TableRow>
            {COLUMNS.map(({ field, label, right }) => {
              if (field === null) {
                return (
                  <TableCell key={label} align={right ? 'right' : 'left'}>
                    {label}
                  </TableCell>
                );
              }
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
          </TableRow>
        </TableHead>
        <TableBody>
          {users.map((user) => (
            // No row hover: only the name links.
            <TableRow key={user.id}>
              <TableCell>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, minWidth: 0 }}>
                  <Avatar
                    aria-hidden
                    sx={{
                      width: 32,
                      height: 32,
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      bgcolor: 'avatar.bg',
                      color: 'avatar.fg',
                    }}
                  >
                    {initialsOf(user.displayName)}
                  </Avatar>
                  <Box sx={{ minWidth: 0 }}>
                    <Link
                      component={NextLink}
                      href={`${PLATFORM_USERS_HREF}/${user.id}`}
                      variant="body2"
                      noWrap
                      title={user.displayName}
                      sx={{ display: 'block', maxWidth: NAME_MAX_WIDTH, fontWeight: 700 }}
                    >
                      {user.displayName}
                      <LinkPendingIndicator />
                    </Link>
                    <Typography
                      variant="caption"
                      noWrap
                      title={user.username}
                      sx={{
                        display: 'block',
                        maxWidth: NAME_MAX_WIDTH,
                        fontFamily: 'monospace',
                        color: 'text.secondary',
                      }}
                    >
                      {user.username}
                    </Typography>
                  </Box>
                </Box>
              </TableCell>
              <TableCell>
                <TruncatedText value={user.email} maxWidth={NAME_MAX_WIDTH} />
              </TableCell>
              <TableCell>
                <StatusChip value={user.userStatus} label={userStatusLabel(user.userStatus)} />
              </TableCell>
              <TableCell align="right">
                <CountCell value={user.membershipCount} />
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatInstant(user.createdAt, 'UTC').date}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
