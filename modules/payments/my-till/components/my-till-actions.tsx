'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { useToast } from '@/components/providers/toast-provider';
import { PAY_CASH_PATH, TILL_SAVINGS_PATH } from '../../cash-out/cash-out-rules';
import { TAKE_CASH_PATH } from '../../receipts/receipt-rules';
import { SEND_CASH_PATH } from '../../transfers/transfer-rules';
import { closeDay, resumeTill } from '../my-till-actions';
import { COUNT_PATH, type DayAct } from '../my-till-rules';

const LABELS: Record<DayAct, string> = {
  take: 'Take cash',
  pay: 'Pay cash out',
  savings: 'Take out savings',
  send: 'Send cash',
  count: 'Count and close',
  resume: 'Count again',
  close: 'Close the till',
};
const LINKS: Partial<Record<DayAct, string>> = {
  take: TAKE_CASH_PATH,
  pay: PAY_CASH_PATH,
  savings: TILL_SAVINGS_PATH,
  send: SEND_CASH_PATH,
  count: COUNT_PATH,
};

/** What the holder of a till does next, the first act being the next step. */
export function MyTillActions({
  subject,
  sessionId,
  acts,
  contextOrganisationId,
}: {
  subject: string;
  sessionId: string;
  acts: readonly DayAct[];
  contextOrganisationId: string;
}) {
  const notify = useToast();
  const [open, setOpen] = useState<DayAct | null>(null);
  const close = () => {
    setOpen(null);
  };
  const succeed = (message: string) => () => {
    close();
    notify(message);
  };
  const [primary, secondary, ...more] = acts.map((id): HeaderAction => {
    const href = LINKS[id];
    return href === undefined
      ? {
          id,
          label: LABELS[id],
          onSelect: () => {
            setOpen(id);
          },
        }
      : { id, label: LABELS[id], href };
  });
  const field = <input type="hidden" name="sessionId" value={sessionId} />;
  return (
    <>
      <HeaderActions subject={subject} primary={primary} secondary={secondary} more={more} />
      <ConfirmDialog
        open={open === 'resume'}
        title="Count again?"
        description="The count you saved is dropped and the till is open again. Count it once more when you are ready."
        confirmLabel={LABELS.resume}
        tone="primary"
        action={resumeTill}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={succeed('The till is open again')}
      >
        {field}
      </ConfirmDialog>
      <ConfirmDialog
        open={open === 'close'}
        title="Close the till?"
        description="This ends your day at it. You can't open another till today, and only a supervisor can open this day again."
        confirmLabel={LABELS.close}
        tone="primary"
        action={closeDay}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={succeed('Till closed')}
      >
        {field}
      </ConfirmDialog>
    </>
  );
}
