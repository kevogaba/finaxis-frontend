'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { useUnsavedChanges } from '@/components/navigation/unsaved-changes';
import { sumAmounts } from '@/lib/accounting/money';
import { formatCash } from '../../tills/till-rules';
import { preparePaymentFile } from '../payment-file-actions';
import { countOfPayouts, TICKED_MAX } from '../payment-file-rules';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** One waiting payout, as a person chooses it. */
export interface PayoutChoice {
  id: string;
  number: string;
  member: string;
  branch: string;
  /** What the institution owes it for. */
  source: string;
  asked: string;
  amount: string;
  /** It is in another file that waits for a second person. */
  taken: boolean;
}

/**
 * The payouts one account can pay, to put in a file: all of them, or those that are ticked. What was
 * ticked stays ticked from page to page, because only the rows change.
 */
export function ChoosePayouts({
  accountId,
  accountName,
  currencyCode,
  choices,
  contextOrganisationId,
}: {
  accountId: string;
  accountName: string;
  currencyCode: string;
  choices: readonly PayoutChoice[];
  contextOrganisationId: string;
}) {
  const [ticked, setTicked] = useState<ReadonlyMap<string, string>>(new Map());
  const [asking, setAsking] = useState<'all' | 'ticked' | null>(null);
  useUnsavedChanges(ticked.size > 0);
  const free = choices.filter(({ taken }) => !taken);
  const here = free.filter(({ id }) => ticked.has(id)).length;
  const total = formatCash(sumAmounts([...ticked.values()]), currencyCode);
  const set = (rows: readonly PayoutChoice[], on: boolean) => {
    const next = new Map(ticked);
    for (const { id, amount } of rows) {
      if (on) next.set(id, amount);
      else next.delete(id);
    }
    setTicked(next);
  };
  const tooMany = ticked.size > TICKED_MAX;
  return (
    <>
      <TableContainer tabIndex={0} role="region" aria-label="Waiting payouts table">
        <Table aria-label="Waiting payouts" sx={{ minWidth: 820 }}>
          <TableHead>
            <TableRow>
              <TableCell padding="checkbox">
                <Checkbox
                  checked={free.length > 0 && here === free.length}
                  indeterminate={here > 0 && here < free.length}
                  onChange={(_event, on) => {
                    set(free, on);
                  }}
                  slotProps={{ input: { 'aria-label': 'Tick every payout on this page' } }}
                />
              </TableCell>
              <TableCell>Payout</TableCell>
              <TableCell>Member</TableCell>
              <TableCell>Branch</TableCell>
              <TableCell>For</TableCell>
              <TableCell>Asked for</TableCell>
              <TableCell sx={NUMERIC}>Amount</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {choices.map((choice) => (
              <TableRow key={choice.id}>
                <TableCell padding="checkbox">
                  {!choice.taken && (
                    <Checkbox
                      checked={ticked.has(choice.id)}
                      onChange={(_event, on) => {
                        set([choice], on);
                      }}
                      slotProps={{ input: { 'aria-label': `Tick payout ${choice.number}` } }}
                    />
                  )}
                </TableCell>
                <TableCell component="th" scope="row">
                  {choice.number}
                  {choice.taken && (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      In another file
                    </Typography>
                  )}
                </TableCell>
                <TableCell>{choice.member}</TableCell>
                <TableCell>{choice.branch}</TableCell>
                <TableCell>{choice.source}</TableCell>
                <TableCell>{choice.asked}</TableCell>
                <TableCell sx={NUMERIC}>{formatCash(choice.amount, currencyCode)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>
      <Box
        sx={{
          ...{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2, px: 4, py: 3 },
          ...{ borderTop: 1, borderColor: 'divider' },
        }}
      >
        <Typography role="status" variant="body2" sx={{ flexGrow: 1, minWidth: 200 }}>
          {ticked.size === 0
            ? 'Tick the payouts to pay, or pay everything that waits.'
            : tooMany
              ? `One file holds at most ${countOfPayouts(TICKED_MAX)} that you tick. Untick some.`
              : `${countOfPayouts(ticked.size)} ticked, ${total}`}
        </Typography>
        {ticked.size > 0 && !tooMany && (
          <Button
            variant="outlined"
            onClick={() => {
              setAsking('ticked');
            }}
          >
            Pay the ticked ones
          </Button>
        )}
        <Button
          variant="contained"
          onClick={() => {
            setAsking('all');
          }}
        >
          Pay everything that waits
        </Button>
      </Box>
      <ConfirmDialog
        open={asking !== null}
        title="Make this payment file?"
        description={
          asking === 'ticked'
            ? `${countOfPayouts(ticked.size)}, ${total}, paid from ${accountName}. A second person approves the file before anybody is paid.`
            : `As many waiting payouts as one file holds, the longest waiting first, paid from ${accountName}. Members without an approved account are left out. A second person approves the file before anybody is paid.`
        }
        confirmLabel="Make the payment file"
        tone="primary"
        action={preparePaymentFile}
        contextOrganisationId={contextOrganisationId}
        onClose={() => {
          setAsking(null);
        }}
        // The action opens the new file.
        onSuccess={() => {
          setAsking(null);
        }}
      >
        <input type="hidden" name="accountId" value={accountId} />
        <input
          type="hidden"
          name="payoutIds"
          value={asking === 'ticked' ? [...ticked.keys()].join(',') : ''}
        />
      </ConfirmDialog>
    </>
  );
}
