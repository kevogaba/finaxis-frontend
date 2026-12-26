'use client';

import { useState } from 'react';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { PAYOUT_ROUTES } from '@/modules/administration/bylaws/bylaw-contract';
import { PAYOUT_ROUTE_LABELS } from '@/modules/administration/bylaws/bylaw-rules';
import { chooseDividendRoute } from '../share-account-actions';
import type { ShareAccount } from '../share-account-contract';

interface ShareAccountActionsProps {
  accountId: string;
  accountNumber: string;
  /** `null` where this person can't record a payment on it now. */
  payHref: string | null;
  /** `null` where this person can't ask for a transfer out of it. */
  transferHref: string | null;
  choosesRoute: boolean;
  payoutRoute: ShareAccount['payoutRoute'];
  contextOrganisationId: string;
}

/** What can be done to an account: record a payment, ask for a transfer, and choose where
 * its dividends go. */
export function ShareAccountActions({
  accountId,
  accountNumber,
  payHref,
  transferHref,
  choosesRoute,
  payoutRoute,
  contextOrganisationId,
}: ShareAccountActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  return (
    <>
      <HeaderActions
        subject={`account ${accountNumber}`}
        primary={payHref === null ? null : { id: 'pay', label: 'Record payment', href: payHref }}
        secondary={
          transferHref === null
            ? null
            : { id: 'transfer', label: 'Transfer shares', href: transferHref }
        }
        more={
          choosesRoute
            ? [
                {
                  id: 'route',
                  label: 'Choose where dividends go',
                  onSelect: () => {
                    setOpen(true);
                  },
                },
              ]
            : []
        }
      />
      <ReasonDialog
        open={open}
        title="Where should dividends go?"
        description="The member's choice for dividends paid out from now on. It wins over the by-laws."
        confirmLabel="Save"
        reason="none"
        action={chooseDividendRoute}
        onClose={() => {
          setOpen(false);
        }}
        onSuccess={() => {
          setOpen(false);
          notify('Choice saved');
        }}
        contextOrganisationId={contextOrganisationId}
        fields={(fieldErrors) => (
          <>
            <input type="hidden" name="accountId" value={accountId} />
            <TextField
              select
              name="route"
              label="Dividends go to"
              defaultValue={payoutRoute ?? ''}
              error={fieldErrors.route !== undefined}
              helperText={
                fieldErrors.route ??
                'Savings and cash can’t be paid from here yet: the dividend stays owed to the member until they can.'
              }
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
            >
              <MenuItem value="">As the by-laws say</MenuItem>
              {PAYOUT_ROUTES.map((route) => (
                <MenuItem key={route} value={route}>
                  {PAYOUT_ROUTE_LABELS[route]}
                </MenuItem>
              ))}
            </TextField>
          </>
        )}
      />
    </>
  );
}
