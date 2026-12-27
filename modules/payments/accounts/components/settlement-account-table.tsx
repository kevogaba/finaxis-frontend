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
import type { BranchIndexEntry } from '@/lib/api/lookups';
import { shortId } from '@/lib/format';
import type { SettlementAccount } from '../settlement-account-contract';
import { accountPath, KIND_LABELS, numberEnding, STATUS_LABELS } from '../settlement-account-rules';

/** The accounts by code, the platform's one order. */
export function SettlementAccountTable({
  accounts,
  branches,
}: {
  accounts: readonly SettlementAccount[];
  branches: ReadonlyMap<string, BranchIndexEntry>;
}) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Bank accounts and floats table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Bank accounts and floats" sx={{ minWidth: 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>Name</TableCell>
            <TableCell>Code</TableCell>
            <TableCell>Kind</TableCell>
            <TableCell>Account number</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {accounts.map((account) => (
            <TableRow key={account.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={accountPath(account.id)}
                  variant="body2"
                  noWrap
                  title={account.name}
                  sx={{ display: 'block', maxWidth: 320, fontWeight: 700 }}
                >
                  {account.name}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell sx={{ fontFamily: 'monospace' }}>{account.code}</TableCell>
              <TableCell>{KIND_LABELS[account.kind]}</TableCell>
              <TableCell>{numberEnding(account.accountNumberMasked) ?? '—'}</TableCell>
              <TableCell>
                {branches.get(account.branchId)?.name ?? `Branch ${shortId(account.branchId)}`}
              </TableCell>
              <TableCell>
                <StatusChip value={account.status} label={STATUS_LABELS[account.status]} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
