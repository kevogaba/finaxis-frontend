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
import {
  ACCOUNT_CLASSES,
  CLASSIFICATION_SCHEMES,
  GL_ACCOUNT_STATUSES,
  labelFor,
  statusTone,
} from '../../reference-data';
import type { UnclassifiedAccount } from '../classification-contract';

/** One page of accounts without a reporting line, by code. Server Component. */
export function UnclassifiedTable({ accounts }: { accounts: readonly UnclassifiedAccount[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Unclassified accounts table">
      <Table aria-label="Unclassified accounts" sx={{ minWidth: 680 }}>
        <TableHead>
          <TableRow>
            <TableCell>Account</TableCell>
            <TableCell>Class</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Missing from</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {accounts.map((account) => (
            <TableRow key={account.accountId}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`/accounting/accounts/${account.accountId}`}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  {account.code} {account.name}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell>{labelFor(ACCOUNT_CLASSES, account.accountClass)}</TableCell>
              <TableCell>
                <StatusChip
                  value={account.status}
                  label={labelFor(GL_ACCOUNT_STATUSES, account.status)}
                  tone={statusTone(account.status)}
                />
              </TableCell>
              <TableCell>
                {account.missing
                  .map((scheme) => labelFor(CLASSIFICATION_SCHEMES, scheme))
                  .join(', ')}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
