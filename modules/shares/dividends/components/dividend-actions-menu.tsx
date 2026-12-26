'use client';

import { useEffect, useState } from 'react';
import TextField from '@mui/material/TextField';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { KeepCurrent } from '@/modules/members/imports/components/keep-current';
import {
  approveDividend,
  cancelDividend,
  computeDividend,
  payOutDividend,
  returnDividend,
  reverseDividend,
  submitDividend,
  withdrawDividend,
} from '../dividend-actions';
import { ratesPath, type DividendAct } from '../dividend-rules';
import { REFERENCE_MAX } from '../dividend-schemas';

const PRIMARY: readonly DividendAct[] = ['submit', 'approve', 'payOut'];
const SECONDARY: readonly DividendAct[] = ['rates', 'return', 'withdraw'];
const DANGER: readonly DividendAct[] = ['cancel', 'reverse'];

/** How long the page follows a payout: the platform doesn't say when one has ended. */
const FOLLOW_MS = 30_000;

interface DividendActionsMenuProps {
  dividendId: string;
  acts: readonly DividendAct[];
  /** What approving does, with what it costs. */
  approval: string;
  /** What paying out does. */
  payOut: string;
  /** Whether some of it was paid already, so the rest is tried again. */
  paidBefore: boolean;
  contextOrganisationId: string;
}

/** What this person can do with a dividend, and the dialog of each. */
export function DividendActionsMenu({
  dividendId,
  acts,
  approval,
  payOut,
  paidBefore,
  contextOrganisationId,
}: DividendActionsMenuProps) {
  const notify = useToast();
  const [open, setOpen] = useState<DividendAct | null>(null);
  const [paying, setPaying] = useState(false);
  useEffect(() => {
    if (!paying) return;
    const timer = setTimeout(() => {
      setPaying(false);
    }, FOLLOW_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [paying]);
  const labels: Record<DividendAct, string> = {
    submit: 'Submit for approval',
    rates: 'Change rates',
    compute: 'Work out again',
    cancel: 'Cancel dividend',
    withdraw: 'Withdraw',
    approve: 'Approve',
    return: 'Return',
    payOut: paidBefore ? 'Pay what is still owed' : 'Pay out',
    reverse: 'Reverse dividend',
  };
  const items = acts.map((id) =>
    id === 'rates'
      ? { id, label: labels[id], href: ratesPath(dividendId) }
      : {
          id,
          label: labels[id],
          danger: DANGER.includes(id),
          onSelect: () => {
            setOpen(id);
          },
        },
  );
  const primary = items.find(({ id }) => PRIMARY.includes(id));
  const secondary = items.find(({ id }) => SECONDARY.includes(id));
  const more = items.filter((item) => item !== primary && item !== secondary);
  const close = () => {
    setOpen(null);
  };
  const shared = (id: DividendAct, message: string) => ({
    open: open === id,
    contextOrganisationId,
    onClose: close,
    onSuccess: () => {
      close();
      notify(message);
      if (id === 'payOut') setPaying(true);
    },
  });
  const target = <input type="hidden" name="dividendId" value={dividendId} />;
  return (
    <>
      {paying && <KeepCurrent />}
      <HeaderActions subject="this dividend" primary={primary} secondary={secondary} more={more} />
      <ReasonDialog
        {...shared('submit', 'Submitted for approval')}
        title="Submit this dividend?"
        description="Someone else checks it and approves it. The rates can’t change while it waits."
        confirmLabel="Submit"
        reason="none"
        action={submitDividend}
        fields={(errors) => (
          <>
            {target}
            <TextField
              name="regulatorReference"
              label="Regulator’s approval reference"
              error={Boolean(errors.regulatorReference)}
              helperText={
                errors.regulatorReference ?? 'Optional. Needed where the law asks for an approval.'
              }
              slotProps={{ htmlInput: { maxLength: REFERENCE_MAX } }}
            />
          </>
        )}
      />
      <ConfirmDialog
        {...shared('compute', 'Working the figures out again')}
        title="Work the figures out again?"
        description="Every account’s dividend is worked out from the share accounts and by-laws as they are now."
        confirmLabel="Work out again"
        action={computeDividend}
      >
        {target}
      </ConfirmDialog>
      <ConfirmDialog
        {...shared('cancel', 'Dividend cancelled')}
        title="Cancel this dividend?"
        description="It is closed without posting anything. You can declare another from the same surplus."
        confirmLabel="Cancel dividend"
        tone="error"
        action={cancelDividend}
      >
        {target}
      </ConfirmDialog>
      <ConfirmDialog
        {...shared('withdraw', 'Dividend withdrawn')}
        title="Withdraw this dividend?"
        description="It goes back to a draft, so you can change it and submit it again."
        confirmLabel="Withdraw"
        action={withdrawDividend}
      >
        {target}
      </ConfirmDialog>
      <ReasonDialog
        {...shared('return', 'Dividend returned')}
        title="Return this dividend?"
        description="It goes back to a draft for whoever prepared it."
        confirmLabel="Return"
        reason="required"
        reasonLabel="What needs to change"
        action={returnDividend}
        fields={() => target}
      />
      <ConfirmDialog
        {...shared('approve', 'Dividend approved')}
        title="Approve this dividend?"
        description={approval}
        confirmLabel="Approve and post"
        action={approveDividend}
      >
        {target}
      </ConfirmDialog>
      <ConfirmDialog
        {...shared('payOut', 'Paying out started')}
        title={paidBefore ? 'Pay what is still owed?' : 'Pay out this dividend?'}
        description={payOut}
        confirmLabel="Pay out"
        action={payOutDividend}
      >
        {target}
      </ConfirmDialog>
      <ReasonDialog
        {...shared('reverse', 'Dividend reversed')}
        title="Reverse this dividend?"
        description="Everything it posted is undone, the tax too. You can then declare another from the same surplus."
        confirmLabel="Reverse dividend"
        reason="required"
        reasonLabel="Reason for reversing"
        tone="error"
        action={reverseDividend}
        fields={() => target}
      />
    </>
  );
}
