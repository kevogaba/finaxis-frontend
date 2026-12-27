import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import { formatBusinessDate } from '@/lib/format';
import { formatShareAmount } from '../../products/share-product-rules';
import type { ShareMovement } from '../share-account-contract';
import { afterReversal } from '../payment-rules';
import { MOVEMENT_LABELS, movementReference } from '../share-account-rules';
import { ReversePaymentButton } from './reverse-payment-button';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

interface ShareMovementTableProps {
  movements: readonly ShareMovement[];
  /** The payments this person can reverse now. */
  reversible: readonly string[];
  /** What the account holds now. */
  paidAmount: string;
  contextOrganisationId: string;
}

/** One page of what moved an account, the newest first. Server Component. */
export function ShareMovementTable({
  movements,
  reversible,
  paidAmount,
  contextOrganisationId,
}: ShareMovementTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Movements table">
      <Table aria-label="Movements" sx={{ minWidth: 640 }}>
        <TableHead>
          <TableRow>
            <TableCell>Date</TableCell>
            <TableCell>What happened</TableCell>
            <TableCell>Reference</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            {reversible.length > 0 && <TableCell align="right">Actions</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {movements.map((movement) => (
            <TableRow key={movement.id}>
              <TableCell component="th" scope="row">
                {formatBusinessDate(movement.valueDate, 'short')}
              </TableCell>
              <TableCell>
                <Typography variant="body2" component="span" sx={{ mr: 2 }}>
                  {MOVEMENT_LABELS[movement.type]}
                </Typography>
                {movement.reversedByMovementId !== null && <StatusChip value="REVERSED" />}
                {movement.reason !== null && (
                  <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                    {movement.reason}
                  </Typography>
                )}
              </TableCell>
              <TableCell>{movementReference(movement) ?? '—'}</TableCell>
              <TableCell sx={NUMERIC}>
                {formatShareAmount(movement.amount, movement.currencyCode)}
              </TableCell>
              {reversible.length > 0 && (
                <TableCell align="right">
                  {reversible.includes(movement.id) && (
                    <ReversePaymentButton
                      movementId={movement.id}
                      receiptNumber={movementReference(movement) ?? ''}
                      amount={formatShareAmount(movement.amount, movement.currencyCode)}
                      goesBackTo={afterReversal(paidAmount, movement)}
                      contextOrganisationId={contextOrganisationId}
                    />
                  )}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
