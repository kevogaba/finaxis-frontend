'use client';

import { createContext, use, useMemo, useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Typography from '@mui/material/Typography';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult, FormAction } from '@/lib/api/action-result';
import { approveRatesAction, rejectRatesAction } from '../rate-actions';

/** A rate the reader may decide, as the dialogs list it. */
export interface DecidableRate {
  id: string;
  title: string;
  text: string;
}

interface Selection {
  rates: readonly DecidableRate[];
  chosen: ReadonlySet<string>;
  choose: (ids: ReadonlySet<string>) => void;
}

const SelectionContext = createContext<Selection | null>(null);

function useSelection(): Selection {
  const selection = use(SelectionContext);
  if (selection === null) throw new Error('Rate selection needs its provider.');
  return selection;
}

interface RateSelectionProviderProps {
  /** The rates on this page that the reader may decide. */
  rates: readonly DecidableRate[];
  children: ReactNode;
}

/** Holds which rates are chosen, while the table around the checkboxes stays on the server. */
export function RateSelectionProvider({ rates, children }: RateSelectionProviderProps) {
  const [picked, choose] = useState<ReadonlySet<string>>(new Set());
  const value = useMemo(
    () => ({
      rates,
      // A rate that left the page, or was decided since, is no longer chosen.
      chosen: new Set(rates.map((rate) => rate.id).filter((id) => picked.has(id))),
      choose,
    }),
    [rates, picked],
  );
  return <SelectionContext value={value}>{children}</SelectionContext>;
}

export function SelectAllRates() {
  const { rates, chosen, choose } = useSelection();
  const all = chosen.size === rates.length;
  return (
    <Checkbox
      checked={all}
      indeterminate={chosen.size > 0 && !all}
      onChange={() => {
        choose(new Set(all ? [] : rates.map((rate) => rate.id)));
      }}
      slotProps={{ input: { 'aria-label': 'Select all rates you can decide' } }}
    />
  );
}

export function SelectRate({ rateId, title }: { rateId: string; title: string }) {
  const { chosen, choose } = useSelection();
  return (
    <Checkbox
      checked={chosen.has(rateId)}
      onChange={(_event, checked) => {
        const next = new Set(chosen);
        if (checked) next.add(rateId);
        else next.delete(rateId);
        choose(next);
      }}
      slotProps={{ input: { 'aria-label': `Select ${title}` } }}
    />
  );
}

/** Says which of the chosen rates a refusal is about. */
const namingTheRate =
  (action: FormAction, rates: readonly DecidableRate[]): FormAction =>
  async (previous, formData): Promise<ActionResult> => {
    const result = await action(previous, formData);
    if (result.ok) return result;
    const index = /^rate_ids\[(\d+)\]$/.exec(result.field ?? '')?.[1];
    const rate = index === undefined ? undefined : rates[Number(index)];
    return rate === undefined
      ? result
      : { ...result, formError: `None were decided. ${rate.title}: ${result.formError}` };
  };

const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

/** How many rates are chosen, and approving or rejecting them together. */
export function RateSelectionBar({ contextOrganisationId }: { contextOrganisationId?: string }) {
  const { rates, chosen, choose } = useSelection();
  const notify = useToast();
  const [open, setOpen] = useState<'approve' | 'reject' | null>(null);
  const listed = rates.filter((rate) => chosen.has(rate.id));
  const close = () => {
    setOpen(null);
  };
  const shared = {
    contextOrganisationId,
    onClose: close,
  };
  const done = (verb: string) => () => {
    close();
    choose(new Set());
    notify(`${counted(listed.length, 'exchange rate')} ${verb}`);
  };
  const what = (
    <>
      <input type="hidden" name="rateIds" value={JSON.stringify(listed.map((rate) => rate.id))} />
      <Box
        component="ul"
        aria-label="Rates chosen"
        tabIndex={0}
        sx={{
          listStyle: 'disc',
          m: 0,
          pl: 5,
          display: 'grid',
          gap: 1,
          maxHeight: 240,
          overflow: 'auto',
        }}
      >
        {listed.map((rate) => (
          <Typography key={rate.id} component="li" variant="body2">
            {rate.title}: {rate.text}
          </Typography>
        ))}
      </Box>
    </>
  );
  return (
    <Box
      sx={{
        px: 4,
        py: 2,
        minHeight: 56,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 3,
        borderBottom: 1,
        borderColor: 'divider',
      }}
    >
      <Typography variant="body2" role="status">
        {listed.length === 0
          ? 'Select rates to approve or reject them together.'
          : `${counted(listed.length, 'rate')} selected`}
      </Typography>
      {listed.length > 0 && (
        <>
          <Button
            variant="contained"
            size="small"
            onClick={() => {
              setOpen('approve');
            }}
          >
            Approve
          </Button>
          <Button
            variant="outlined"
            size="small"
            onClick={() => {
              setOpen('reject');
            }}
          >
            Reject
          </Button>
        </>
      )}
      <ConfirmDialog
        {...shared}
        open={open === 'approve'}
        title={`Approve ${counted(listed.length, 'exchange rate')}?`}
        description="Each becomes the rate for its day and replaces the approved one, if there is one. If one can't be approved, none are."
        confirmLabel="Approve"
        action={namingTheRate(approveRatesAction, listed)}
        onSuccess={done('approved')}
      >
        {what}
      </ConfirmDialog>
      <ReasonDialog
        {...shared}
        open={open === 'reject'}
        title={`Reject ${counted(listed.length, 'exchange rate')}?`}
        description="They are closed without being used, and the reason is kept on each. If one can't be rejected, none are."
        confirmLabel="Reject"
        tone="error"
        reason="required"
        reasonLabel="Reason for rejecting"
        reasonMinLength={1}
        fields={() => what}
        action={namingTheRate(rejectRatesAction, listed)}
        onSuccess={done('rejected')}
      />
    </Box>
  );
}
