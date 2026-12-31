'use client';

import { useEffect, useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { KeepCurrent } from '@/modules/members/imports/components/keep-current';
import {
  approveInterest,
  payInterest,
  rejectInterest,
  reverseInterest,
  withdrawInterest,
} from '../interest-actions';
import { minutePath, type InterestAct } from '../interest-rules';

const PRIMARY: readonly InterestAct[] = ['approve', 'pay'];
const SECONDARY: readonly InterestAct[] = ['reject', 'withdraw'];

/** How long the page follows a payment: the platform doesn't say when a run has ended. */
const FOLLOW_MS = 30_000;

interface InterestActionsMenuProps {
  declarationId: string;
  acts: readonly InterestAct[];
  /** A rate for people who leave, which records and pays nothing. */
  leaving: boolean;
  minuteAttached: boolean;
  /** Whether some were paid already, so the rest is tried again. */
  paidBefore: boolean;
  /** What approving and paying do, with what they cost. */
  approval: string;
  payment: string;
  contextOrganisationId: string;
}

/** What this person can do with a declaration, and the dialog of each. */
export function InterestActionsMenu({
  declarationId,
  acts,
  leaving,
  minuteAttached,
  paidBefore,
  approval,
  payment,
  contextOrganisationId,
}: InterestActionsMenuProps) {
  const notify = useToast();
  const [open, setOpen] = useState<InterestAct | null>(null);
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
  const labels: Record<InterestAct, string> = {
    approve: 'Approve',
    reject: 'Reject',
    withdraw: 'Take back',
    pay: paidBefore ? 'Pay what is still owed' : 'Pay members',
    minute: minuteAttached ? 'Attach another minute' : 'Attach minute',
    reverse: 'Undo the declaration',
  };
  const items = acts.map((id) =>
    id === 'minute'
      ? { id, label: labels[id], href: minutePath(declarationId) }
      : {
          id,
          label: labels[id],
          danger: id === 'reverse',
          onSelect: () => {
            setOpen(id);
          },
        },
  );
  const primary = items.find(({ id }) => PRIMARY.includes(id));
  const secondary =
    items.find(({ id }) => SECONDARY.includes(id)) ??
    items.find(({ id }) => id === 'minute' && !minuteAttached);
  const more = items.filter((item) => item !== primary && item !== secondary);
  const close = () => {
    setOpen(null);
  };
  const shared = (id: InterestAct, message: string) => ({
    open: open === id,
    contextOrganisationId,
    onClose: close,
    onSuccess: () => {
      close();
      notify(message);
      if (id === 'pay') setPaying(true);
    },
  });
  const target = <input type="hidden" name="declarationId" value={declarationId} />;
  const what = leaving ? 'rate' : 'interest';
  return (
    <>
      {paying && <KeepCurrent />}
      <HeaderActions subject={`this ${what}`} primary={primary} secondary={secondary} more={more} />
      <ConfirmDialog
        {...shared('approve', leaving ? 'Rate approved' : 'Interest approved')}
        title={`Approve this ${what}?`}
        description={approval}
        confirmLabel="Approve"
        action={approveInterest}
      >
        {target}
      </ConfirmDialog>
      <ReasonDialog
        {...shared('reject', leaving ? 'Rate rejected' : 'Interest rejected')}
        title={`Reject this ${what}?`}
        description="It is closed without recording or paying anything. Another can then be declared."
        confirmLabel="Reject"
        reason="required"
        reasonLabel="Reason for rejecting"
        tone="error"
        action={rejectInterest}
        fields={() => target}
      />
      <ConfirmDialog
        {...shared('withdraw', leaving ? 'Rate taken back' : 'Interest taken back')}
        title={`Take this ${what} back?`}
        description="It is closed without recording or paying anything. You can declare another."
        confirmLabel="Take it back"
        action={withdrawInterest}
      >
        {target}
      </ConfirmDialog>
      <ConfirmDialog
        {...shared('pay', 'Payment started')}
        title={paidBefore ? 'Pay what is still owed?' : 'Pay the members?'}
        description={payment}
        confirmLabel={labels.pay}
        action={payInterest}
      >
        {target}
      </ConfirmDialog>
      <ReasonDialog
        {...shared('reverse', 'Declaration undone')}
        title="Undo this declaration?"
        description="Everything it recorded in the books is reversed. You can then declare another for the same year."
        confirmLabel="Undo it"
        reason="required"
        reasonLabel="Reason for undoing"
        tone="error"
        action={reverseInterest}
        fields={() => target}
      />
    </>
  );
}
