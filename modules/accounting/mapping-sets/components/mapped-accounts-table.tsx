import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { shortId } from '@/lib/format';
import type { GlAccount } from '../../chart/chart-contract';
import {
  ACCOUNT_ROLES,
  canHoldRole,
  roleLabel,
  toMappableAccount,
  type AccountRole,
} from '../account-roles';
import type { Mapping } from '../mapping-contract';

interface MappedAccountsTableProps {
  mappings: readonly Mapping[];
  /** The accounts by id; one that could not be read is missing and shows its short id. */
  accounts: ReadonlyMap<string, GlAccount>;
  /** Whether the reader may open an account's record. */
  linkAccounts: boolean;
}

/**
 * Every role with the account this set gives it, or "No account", so a gap is as plain as a choice.
 * A role the build does not know still shows its account.
 */
export function MappedAccountsTable({
  mappings,
  accounts,
  linkAccounts,
}: MappedAccountsTableProps) {
  const roles: readonly AccountRole[] = ACCOUNT_ROLES;
  const byRole = new Map(mappings.map((mapping) => [mapping.role, mapping.accountId]));
  const rows = [
    ...roles.map((role) => ({ value: role.value, label: role.label, help: role.help, role })),
    ...mappings
      .filter((mapping) => !roles.some((role) => role.value === mapping.role))
      .map((mapping) => ({
        value: mapping.role,
        label: roleLabel(mapping.role),
        help: '',
        role: null,
      })),
  ];
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Accounts by role table">
      <Table aria-label="Accounts by role" sx={{ minWidth: { sm: 640 } }}>
        <TableHead>
          <TableRow>
            <TableCell>Role</TableCell>
            <TableCell>Account</TableCell>
            <TableCell>Currency</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => {
            const accountId = byRole.get(row.value);
            const account = accountId === undefined ? undefined : accounts.get(accountId);
            const unusable =
              account !== undefined &&
              row.role !== null &&
              !canHoldRole(toMappableAccount(account), row.role);
            const name = account && `${account.code} · ${account.name}`;
            return (
              <TableRow key={row.value}>
                <TableCell component="th" scope="row" sx={{ verticalAlign: 'top' }}>
                  <Typography variant="body2" sx={{ fontWeight: 650 }}>
                    {row.label}
                  </Typography>
                  {/* On a phone the account beside the role matters more than the role's help. */}
                  <Typography
                    variant="body2"
                    sx={{ color: 'text.secondary', display: { xs: 'none', sm: 'block' } }}
                  >
                    {row.help}
                  </Typography>
                </TableCell>
                <TableCell sx={{ verticalAlign: 'top' }}>
                  {accountId === undefined ? (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      No account
                    </Typography>
                  ) : name === undefined ? (
                    <Typography variant="body2">Account {shortId(accountId)}</Typography>
                  ) : linkAccounts ? (
                    <Link
                      component={NextLink}
                      href={`/accounting/accounts/${accountId}`}
                      variant="body2"
                    >
                      {name}
                    </Link>
                  ) : (
                    <Typography variant="body2">{name}</Typography>
                  )}
                  {unusable && (
                    <Box
                      component="span"
                      sx={{ display: 'block', color: 'error.main', typography: 'body2' }}
                    >
                      This account can&apos;t be used for this role any more.
                    </Box>
                  )}
                </TableCell>
                <TableCell sx={{ verticalAlign: 'top' }}>{account?.currencyCode ?? '—'}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
