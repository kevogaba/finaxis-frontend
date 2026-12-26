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
import { formatBusinessDate, shortId } from '@/lib/format';
import { formatShareAmount } from '../../products/share-product-rules';
import type { ShareAccount } from '../share-account-contract';
import { shareAccountPath } from '../share-account-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;
const COUNT = new Intl.NumberFormat('en-GB');

interface ShareAccountTableProps {
  accounts: readonly ShareAccount[];
  branchLabel: (branchId: string) => string;
  /** Names by member id; one the reader can't open shows a short id. Left out on the member's own
   * record, which already says whose accounts these are. */
  members?: ReadonlyMap<string, { displayName: string }>;
}

/** One page of share accounts. Server Component. */
export function ShareAccountTable({ accounts, branchLabel, members }: ShareAccountTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Share accounts table">
      <Table aria-label="Share accounts" sx={{ minWidth: 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>Account</TableCell>
            <TableCell>Product</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell sx={NUMERIC}>Paid</TableCell>
            <TableCell sx={NUMERIC}>Whole shares</TableCell>
            <TableCell>Last movement</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {accounts.map((account) => (
            <TableRow key={account.id}>
              <TableCell component="th" scope="row">
                <Link
                  component={NextLink}
                  href={shareAccountPath(account.id)}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  {account.accountNumber}
                  <LinkPendingIndicator />
                </Link>
                {members && (
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {members.get(account.memberId)?.displayName ??
                      `Member ${shortId(account.memberId)}`}
                  </Typography>
                )}
              </TableCell>
              <TableCell>{account.productName}</TableCell>
              <TableCell>{branchLabel(account.branchId)}</TableCell>
              <TableCell sx={NUMERIC}>
                {formatShareAmount(account.paidAmount, account.currencyCode)}
              </TableCell>
              <TableCell sx={NUMERIC}>
                {account.fullShares === null ? '—' : COUNT.format(account.fullShares)}
              </TableCell>
              <TableCell>
                {account.lastMovementOn === null
                  ? '—'
                  : formatBusinessDate(account.lastMovementOn, 'short')}
              </TableCell>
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
