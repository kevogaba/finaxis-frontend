import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { shortId } from '@/lib/format';
import type { DepositFamily } from '../../families';
import { formatMoney } from '../../products/deposit-product-rules';
import type { DepositAccount } from '../deposit-account-contract';
import { accountPath, heldText } from '../deposit-account-rules';

export const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

interface DepositAccountTableProps {
  family: DepositFamily;
  accounts: readonly DepositAccount[];
  /** Names by member id; one the reader can't open shows a short id. */
  members: ReadonlyMap<string, { displayName: string }>;
}

export function AccountLink({
  family,
  id,
  accountNumber,
}: Pick<DepositAccount, 'id' | 'accountNumber'> & { family: DepositFamily }) {
  return (
    <Link
      component={NextLink}
      href={accountPath(family, id)}
      variant="body2"
      sx={{ fontWeight: 700 }}
    >
      {accountNumber}
      <LinkPendingIndicator />
    </Link>
  );
}

function Under({ children }: { children: string }) {
  return (
    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
      {children}
    </Typography>
  );
}

/** One page of a family's accounts. Server Component. */
export function DepositAccountTable({ family, accounts, members }: DepositAccountTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Accounts table">
      <Table aria-label="Accounts" sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>Account</TableCell>
            <TableCell>Member</TableCell>
            <TableCell>Product</TableCell>
            <TableCell sx={NUMERIC}>Balance</TableCell>
            <TableCell sx={NUMERIC}>On hold</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {accounts.map((account) => (
            <TableRow key={account.id}>
              <TableCell component="th" scope="row">
                <AccountLink family={family} {...account} />
              </TableCell>
              <TableCell>
                {members.get(account.memberId)?.displayName ??
                  `Member ${shortId(account.memberId)}`}
              </TableCell>
              <TableCell>
                {account.productName}
                {account.savings?.name && <Under>{account.savings.name}</Under>}
              </TableCell>
              <TableCell sx={NUMERIC}>
                {formatMoney(account.balance, account.currencyCode)}
                {account.savings?.termRunning && <Under>Fixed for a period</Under>}
              </TableCell>
              <TableCell sx={NUMERIC}>{heldText(account) ?? '—'}</TableCell>
              <TableCell>
                <StatusChip value={account.status} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
