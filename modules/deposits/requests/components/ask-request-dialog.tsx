'use client';

import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { DepositFamily } from '../../families';
import { askDepositRequest } from '../deposit-request-actions';
import type { RequestKind } from '../deposit-request-contract';
import { REQUEST_WORDS } from '../deposit-request-rules';

/** The account a request is about. */
export interface AskedAccount {
  id: string;
  family: DepositFamily;
  accountNumber: string;
  currencyCode: string;
}

/** Asks for an act on an account, with a reason. It waits for a second person. A legal hold states
 * more, on a page of its own (`LegalHoldForm`). */
export function AskRequestDialog({
  account,
  kind,
  hold = null,
  onClose,
  contextOrganisationId,
}: {
  account: AskedAccount;
  /** What is asked, or `null` while the dialog is closed. */
  kind: Exclude<RequestKind, 'PLACE_HOLD'> | null;
  /** The legal hold to lift, and what it keeps. */
  hold?: { id: string; about: string } | null;
  onClose: () => void;
  contextOrganisationId: string;
}) {
  const notify = useToast();
  if (kind === null) return null;
  const words = REQUEST_WORDS[kind];
  const about = hold === null ? '' : `, ${hold.about}`;
  return (
    <ReasonDialog
      open
      title={words.ask}
      description={`${account.accountNumber}${about}. ${words.effect} Nothing changes until a second person approves.`}
      confirmLabel="Ask for approval"
      reason="required"
      reasonLabel="Why"
      reasonHelperText="Whoever approves reads this. It is kept with the account."
      action={askDepositRequest}
      onClose={onClose}
      onSuccess={() => {
        onClose();
        notify('Sent for approval');
      }}
      contextOrganisationId={contextOrganisationId}
      fields={() => (
        <>
          <input type="hidden" name="family" value={account.family} />
          <input type="hidden" name="accountId" value={account.id} />
          <input type="hidden" name="kind" value={kind} />
          {hold !== null && <input type="hidden" name="holdId" value={hold.id} />}
        </>
      )}
    />
  );
}
