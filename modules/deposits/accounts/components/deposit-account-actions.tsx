'use client';

import { useState } from 'react';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { INTEREST_ROUTES } from '@/modules/administration/bylaws/bylaw-contract';
import { INTEREST_ROUTE_LABELS } from '@/modules/administration/bylaws/bylaw-rules';
import type { DepositFamily } from '../../families';
import { AskRequestDialog } from '../../requests/components/ask-request-dialog';
import type { RequestKind } from '../../requests/deposit-request-contract';
import { newHoldPath, REQUEST_WORDS } from '../../requests/deposit-request-rules';
import { chooseInterestRoute } from '../deposit-account-actions';
import type { DepositAccount } from '../deposit-account-contract';
import { detailsPath, newMonthlyPath } from '../deposit-account-rules';

interface DepositAccountActionsProps {
  account: Pick<DepositAccount, 'id' | 'accountNumber' | 'interestRoute' | 'currencyCode'>;
  family: DepositFamily;
  /** Keeps accounts at its branch. */
  changes: boolean;
  /** What they can ask a second person for now. */
  asks: readonly RequestKind[];
  /** The page money is taken out on, where the reader may. */
  takeOutHref: string | null;
  /** Where money is moved, and pays what the member owes, where the reader may. */
  moving: { move: string; payOwed: string } | null;
  /** What a fixed or call deposit's money can do next, and the page it is ended early on. */
  term?: {
    next: { label: string; href: string; places: boolean };
    endEarlyHref: string | null;
  } | null;
  contextOrganisationId: string;
}

/** What can be done on an account by someone who keeps accounts, or takes money out, at its branch. */
export function DepositAccountActions({
  account,
  family,
  changes,
  asks,
  takeOutHref,
  moving,
  term = null,
  contextOrganisationId,
}: DepositAccountActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<Exclude<RequestKind, 'PLACE_HOLD'> | null>(null);
  const subject = `account ${account.accountNumber}`;
  const askItems = asks.map((kind) => {
    const item = { id: kind, label: REQUEST_WORDS[kind].label };
    if (kind === 'PLACE_HOLD') return { ...item, href: newHoldPath(family, account.id) };
    return {
      ...item,
      onSelect: () => {
        setAsking(kind);
      },
    };
  });
  const askDialog = (
    <AskRequestDialog
      account={{ ...account, family }}
      kind={asking}
      onClose={() => {
        setAsking(null);
      }}
      contextOrganisationId={contextOrganisationId}
    />
  );
  if (family === 'savings') {
    const takeOut =
      takeOutHref === null ? [] : [{ id: 'withdraw', label: 'Take money out', href: takeOutHref }];
    const move = moving === null ? null : { id: 'move', label: 'Move money', href: moving.move };
    const next = term && { id: 'term', label: term.next.label, href: term.next.href };
    const places = term?.next.places === true;
    return (
      <>
        <HeaderActions
          subject={subject}
          primary={places ? next : takeOut[0]}
          secondary={places ? move : (next ?? move)}
          more={[
            ...(places ? takeOut : []),
            ...(moving === null
              ? []
              : [{ id: 'owed', label: 'Pay what the member owes', href: moving.payOwed }]),
            ...(changes
              ? [{ id: 'details', label: 'Change details', href: detailsPath(account.id) }]
              : []),
            ...askItems,
            ...(term?.endEarlyHref
              ? [{ id: 'end-early', label: 'End it early', href: term.endEarlyHref, danger: true }]
              : []),
          ]}
        />
        {askDialog}
      </>
    );
  }
  return (
    <>
      <HeaderActions
        subject={subject}
        secondary={{
          id: 'monthly',
          label: 'Change the monthly amount',
          href: newMonthlyPath(account.id),
        }}
        more={[
          {
            id: 'route',
            label: 'Choose where interest goes',
            onSelect: () => {
              setOpen(true);
            },
          },
          ...askItems,
        ]}
      />
      {askDialog}
      <ReasonDialog
        open={open}
        title="Where should the yearly interest go?"
        description="The member's choice for interest paid from now on. It wins over the by-laws."
        confirmLabel="Save"
        reason="none"
        action={chooseInterestRoute}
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
            <input type="hidden" name="accountId" value={account.id} />
            <TextField
              select
              name="route"
              label="Yearly interest goes to"
              defaultValue={account.interestRoute ?? ''}
              error={fieldErrors.route !== undefined}
              helperText={fieldErrors.route}
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
            >
              <MenuItem value="">As the by-laws say</MenuItem>
              {INTEREST_ROUTES.map((route) => (
                <MenuItem key={route} value={route}>
                  {INTEREST_ROUTE_LABELS[route]}
                </MenuItem>
              ))}
            </TextField>
          </>
        )}
      />
    </>
  );
}
