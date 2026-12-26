import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { formatAmount } from '@/lib/accounting/money';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate, shortId } from '@/lib/format';
import type { OpeningShareLine } from '../opening-shares-contract';
import { OpeningShareRowActions } from './opening-share-row-actions';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

interface OpeningSharesTableProps {
  batchId: string;
  lines: readonly OpeningShareLine[];
  /** Names and numbers by member id; one the reader can't open shows a short id. */
  members: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
  branchLabel: (branchId: string) => string;
  /** Whether the reader may change the lines now. */
  editable: boolean;
  contextOrganisationId: string;
}

/** One page of what the members open with. Server Component. */
export function OpeningSharesTable({
  batchId,
  lines,
  members,
  branchLabel,
  editable,
  contextOrganisationId,
}: OpeningSharesTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Members' shares table">
      <Table aria-label="Members' shares" sx={{ minWidth: 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>Member</TableCell>
            <TableCell>Share account</TableCell>
            <TableCell>Product</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell>First paid</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            {editable && <TableCell sx={{ textAlign: 'right' }}>Actions</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((line) => {
            const member = members.get(line.memberId);
            const name = member?.displayName ?? `Member ${shortId(line.memberId)}`;
            return (
              <TableRow key={line.accountId}>
                <TableCell>
                  {name}
                  {member?.memberNumber && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {member.memberNumber}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>{line.accountNumber}</TableCell>
                <TableCell>{line.productCode}</TableCell>
                <TableCell>{branchLabel(line.branchId)}</TableCell>
                <TableCell>
                  {line.firstPaidOn === null ? '—' : formatBusinessDate(line.firstPaidOn, 'short')}
                </TableCell>
                <TableCell sx={NUMERIC}>{formatAmount(line.amount, line.currencyCode)}</TableCell>
                {editable && (
                  <TableCell sx={{ textAlign: 'right' }}>
                    <OpeningShareRowActions
                      batchId={batchId}
                      memberId={line.memberId}
                      productId={line.productId}
                      name={name}
                      productCode={line.productCode}
                      currencyCode={line.currencyCode}
                      amount={line.amount}
                      firstPaidOn={line.firstPaidOn === null ? '' : fromWireDate(line.firstPaidOn)}
                      contextOrganisationId={contextOrganisationId}
                    />
                  </TableCell>
                )}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
