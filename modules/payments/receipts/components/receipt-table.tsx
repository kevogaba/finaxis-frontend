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
import { formatCash } from '../../tills/till-rules';
import type { Receipt } from '../receipt-contract';
import {
  CHANNEL_LABELS,
  RECEIPT_STATUS_LABELS,
  RECEIPT_TONES,
  receiptPath,
} from '../receipt-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

export interface PayerNames {
  members: ReadonlyMap<string, { displayName: string; memberNumber: string | null }>;
  employers: ReadonlyMap<string, string>;
}

/** Whose money a receipt was, and the member's number under it. */
function payerOf({ memberId, employerId }: Receipt, { members, employers }: PayerNames) {
  if (memberId !== null) {
    const member = members.get(memberId);
    return {
      name: member?.displayName ?? `Member ${shortId(memberId)}`,
      number: member?.memberNumber ?? null,
    };
  }
  if (employerId === null) return { name: 'Nobody known', number: null };
  return { name: employers.get(employerId) ?? `Employer ${shortId(employerId)}`, number: null };
}

/** Money received, the newest first. Without `names` they are one member's, on their own record. */
export function ReceiptTable({
  receipts,
  names,
}: {
  receipts: readonly Receipt[];
  names?: PayerNames;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Receipts table">
      <Table aria-label="Receipts" sx={{ minWidth: names ? 820 : 640 }}>
        <TableHead>
          <TableRow>
            <TableCell>Receipt</TableCell>
            {names && <TableCell>Member or employer</TableCell>}
            <TableCell>Came by</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Date</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {receipts.map((receipt) => {
            const payer = names && payerOf(receipt, names);
            return (
              <TableRow key={receipt.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={receiptPath(receipt.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {receipt.number}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                {payer && (
                  <TableCell>
                    {payer.name}
                    {payer.number !== null && (
                      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                        {payer.number}
                      </Typography>
                    )}
                  </TableCell>
                )}
                <TableCell>{CHANNEL_LABELS[receipt.channel]}</TableCell>
                <TableCell sx={NUMERIC}>
                  {formatCash(receipt.amount, receipt.currencyCode)}
                </TableCell>
                <TableCell>{formatBusinessDate(receipt.businessDate, 'short')}</TableCell>
                <TableCell>
                  <StatusChip
                    value={receipt.status}
                    label={RECEIPT_STATUS_LABELS[receipt.status]}
                    tone={RECEIPT_TONES[receipt.status]}
                  />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
