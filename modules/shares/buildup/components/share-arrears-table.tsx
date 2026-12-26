import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate } from '@/lib/format';
import { memberSharesPath } from '../../accounts/share-account-rules';
import { formatShareAmount } from '../../products/share-product-rules';
import type { ShareArrears } from '../buildup-contract';
import { milestoneText } from '../buildup-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

interface ShareArrearsTableProps {
  rows: readonly ShareArrears[];
  branchLabel: (branchId: string) => string;
  /** Names by member id; without one the member's number stands alone, and links nowhere. */
  members: ReadonlyMap<string, { displayName: string }>;
}

/** One page of members behind with their compulsory shares. Server Component. */
export function ShareArrearsTable({ rows, branchLabel, members }: ShareArrearsTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Members behind on shares table">
      <Table aria-label="Members behind on shares" sx={{ minWidth: 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>Member</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell>Was due</TableCell>
            <TableCell sx={NUMERIC}>Should have</TableCell>
            <TableCell sx={NUMERIC}>Paid</TableCell>
            <TableCell sx={NUMERIC}>Short by</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => {
            const name = members.get(row.memberId)?.displayName;
            const money = (amount: string) => formatShareAmount(amount, row.currencyCode);
            return (
              <TableRow key={row.memberId}>
                <TableCell component="th" scope="row">
                  {name === undefined ? (
                    row.memberNumber
                  ) : (
                    <>
                      <Link
                        component={NextLink}
                        href={memberSharesPath(row.memberId)}
                        variant="body2"
                        sx={{ fontWeight: 700 }}
                      >
                        {name}
                        <LinkPendingIndicator />
                      </Link>
                      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                        {row.memberNumber}
                      </Typography>
                    </>
                  )}
                </TableCell>
                <TableCell>{branchLabel(row.branchId)}</TableCell>
                <TableCell>
                  {formatBusinessDate(row.dueOn, 'short')}
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {milestoneText(row)}
                  </Typography>
                </TableCell>
                <TableCell sx={NUMERIC}>{money(row.required)}</TableCell>
                <TableCell sx={NUMERIC}>{money(row.paid)}</TableCell>
                <TableCell sx={NUMERIC}>{money(row.shortfall)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
