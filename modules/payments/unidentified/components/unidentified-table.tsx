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
import { formatBusinessDate } from '@/lib/format';
import { daysLate, lateness } from '../../differences/difference-rules';
import { CHANNEL_LABELS, typedReference } from '../../receipts/receipt-rules';
import { formatCash } from '../../tills/till-rules';
import { ITEM_LABELS, ITEM_TONES, itemPath } from '../unidentified-rules';
import type { ItemRow } from '../unidentified-service';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** Money nobody recognises, the oldest first. */
export function UnidentifiedTable({
  rows,
  accountName,
  today,
}: {
  rows: readonly ItemRow[];
  accountName: (accountId: string) => string;
  /** Today's business date, `yyyy-mm-dd`. */
  today: string;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Unidentified money table">
      <Table aria-label="Unidentified money" sx={{ minWidth: 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>What came with it</TableCell>
            <TableCell>Came to</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Since</TableCell>
            <TableCell>Settle by</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ item, receipt: read, waits }) => {
            const receipt = read?.receipt;
            const reference = receipt ? typedReference(receipt.reference) : null;
            const late = daysLate({ open: item.status === 'OPEN', settleBy: item.settleBy }, today);
            return (
              <TableRow key={item.id}>
                <TableCell
                  component="th"
                  scope="row"
                  sx={{ maxWidth: 320, overflowWrap: 'anywhere' }}
                >
                  <Link
                    component={NextLink}
                    href={itemPath(item.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {read?.payer ?? reference ?? 'Nothing was written'}
                    <LinkPendingIndicator />
                  </Link>
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {[read?.payer && reference, receipt?.number].filter(Boolean).join(' · ')}
                  </Typography>
                </TableCell>
                <TableCell>
                  {receipt === undefined
                    ? '—'
                    : receipt.accountId === null
                      ? CHANNEL_LABELS[receipt.channel]
                      : accountName(receipt.accountId)}
                </TableCell>
                <TableCell sx={NUMERIC}>{formatCash(item.amount, item.currencyCode)}</TableCell>
                <TableCell>{formatBusinessDate(item.openedOn, 'short')}</TableCell>
                <TableCell>
                  {item.settleBy === null
                    ? 'No last day'
                    : formatBusinessDate(item.settleBy, 'short')}
                  {late > 0 && (
                    <Typography variant="body2" sx={{ color: 'error.main', fontWeight: 600 }}>
                      {lateness(late)}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  {waits ? (
                    <StatusChip value="PENDING" label="To approve" tone="info" />
                  ) : (
                    <StatusChip
                      value={item.status}
                      label={ITEM_LABELS[item.status]}
                      tone={ITEM_TONES[item.status]}
                    />
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
