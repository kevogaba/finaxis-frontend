import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import { formatInstant } from '@/lib/format';
import { formatMoney } from '../../products/deposit-product-rules';
import type { DepositHold } from '../deposit-request-contract';
import { HOLD_LABELS, HOLD_STATUS } from '../deposit-request-rules';
import type { AskedAccount } from './ask-request-dialog';
import { LiftHoldButton } from './lift-hold-button';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** What is or was held of an account's money. Only a legal hold is lifted here. */
export function DepositHoldTable({
  holds,
  account,
  lifts,
  timeZone,
  contextOrganisationId,
}: {
  holds: readonly DepositHold[];
  account: AskedAccount;
  /** Whether the reader can ask to lift one now. */
  lifts: boolean;
  timeZone: string;
  contextOrganisationId: string;
}) {
  const lifted = (hold: DepositHold) => lifts && hold.kind === 'LEGAL' && hold.status === 'ACTIVE';
  const acts = holds.some(lifted);
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Pledges and holds table">
      <Table aria-label="Pledges and holds" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>What</TableCell>
            <TableCell>For</TableCell>
            <TableCell>Since</TableCell>
            <TableCell sx={NUMERIC}>Amount</TableCell>
            <TableCell>Status</TableCell>
            {acts && <TableCell>Action</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {holds.map((hold) => {
            const { label, tone } = HOLD_STATUS[hold.status];
            const amount = formatMoney(hold.amount, hold.currencyCode);
            return (
              <TableRow key={hold.id}>
                <TableCell component="th" scope="row">
                  {HOLD_LABELS[hold.kind]}
                </TableCell>
                <TableCell sx={{ overflowWrap: 'anywhere', minWidth: 160 }}>
                  {hold.reference}
                </TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>
                  {formatInstant(hold.since, timeZone).date}
                </TableCell>
                <TableCell sx={NUMERIC}>{amount}</TableCell>
                <TableCell>
                  <StatusChip value={hold.status} label={label} tone={tone} />
                  {hold.endedAt !== null && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      {formatInstant(hold.endedAt, timeZone).date}
                    </Typography>
                  )}
                </TableCell>
                {acts && (
                  <TableCell>
                    {lifted(hold) && (
                      <LiftHoldButton
                        account={account}
                        hold={{
                          id: hold.id,
                          reference: hold.reference,
                          about: `${amount} under ${hold.reference}`,
                        }}
                        contextOrganisationId={contextOrganisationId}
                      />
                    )}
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
