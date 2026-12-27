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
import { formatInstant, shortId } from '@/lib/format';
import { formatCash } from '../../tills/till-rules';
import type { PaymentFile } from '../payment-file-contract';
import {
  countOfPayouts,
  PAYMENT_FILE_LABELS,
  PAYMENT_FILE_TONES,
  paymentFilePath,
} from '../payment-file-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** Payment files, the newest first. The platform numbers none, so each is known by when it was
 * made. */
export function PaymentFileTable({
  files,
  accounts,
  person,
  timeZone,
}: {
  files: readonly PaymentFile[];
  accounts: ReadonlyMap<string, { name: string }>;
  person: (id: string) => string;
  timeZone: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Payment files table">
      <Table aria-label="Payment files" sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>Made</TableCell>
            <TableCell>Paid from</TableCell>
            <TableCell>Holds</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Made by</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {files.map((file) => {
            const { date, time } = formatInstant(file.proposedAt, timeZone);
            return (
              <TableRow key={file.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={paymentFilePath(file.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {`${date} · ${time}`}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell>
                  {accounts.get(file.accountId)?.name ?? `Account ${shortId(file.accountId)}`}
                </TableCell>
                <TableCell>{countOfPayouts(file.payoutCount)}</TableCell>
                <TableCell sx={NUMERIC}>
                  {formatCash(file.totalAmount, file.currencyCode)}
                </TableCell>
                <TableCell>{person(file.proposedBy)}</TableCell>
                <TableCell>
                  <StatusChip
                    value={file.status}
                    label={PAYMENT_FILE_LABELS[file.status]}
                    tone={PAYMENT_FILE_TONES[file.status]}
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
