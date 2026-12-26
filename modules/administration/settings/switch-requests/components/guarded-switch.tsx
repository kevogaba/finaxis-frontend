'use client';

import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Switch from '@mui/material/Switch';
import Typography from '@mui/material/Typography';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import NextLink from '@/components/navigation/next-link';
import { useToast } from '@/components/providers/toast-provider';
import { askSwitchOff, turnSwitchOn } from '../switch-request-actions';
import { SWITCH_REQUESTS_PATH } from '../switch-request-rules';

interface GuardedSwitchProps {
  settingKey: string;
  /** The platform's label: the switch's accessible name. */
  label: string;
  checked: boolean;
  /** `settings.update`: turning a check on applies at once. */
  mayTurnOn: boolean;
  /** `maker_checker_switch.disable`: turning one off is a request. */
  mayAskOff: boolean;
  /** The request to turn it off that waits; `undefined` where the requests can't be read. */
  pendingId: string | null | undefined;
  contextOrganisationId?: string;
}

/** One decision's second-person check. The switch moves only once the platform stored the change. */
export function GuardedSwitch({
  settingKey,
  label,
  checked,
  mayTurnOn,
  mayAskOff,
  pendingId,
  contextOrganisationId,
}: GuardedSwitchProps) {
  const notify = useToast();
  const [open, setOpen] = useState<'on' | 'off' | null>(null);
  const changes = checked ? mayAskOff && pendingId === null : mayTurnOn;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const settled = useRef(false);

  // A change that takes the switch away leaves its dialog nothing to give focus back to: it goes to
  // the request that waits, or to the row (SettingRow's role="group", tabIndex={-1}).
  useEffect(() => {
    if (!settled.current || changes || open !== null) return;
    settled.current = false;
    const active = document.activeElement;
    if (active !== document.body && !active?.closest('[role="dialog"], [role="alertdialog"]'))
      return;
    const root = rootRef.current;
    (root?.querySelector('a') ?? root?.closest<HTMLElement>('[role="group"]'))?.focus();
  }, [changes, open]);

  const key = <input type="hidden" name="key" value={settingKey} />;
  const close = () => {
    setOpen(null);
  };
  const done = (message: string) => () => {
    settled.current = true;
    close();
    notify(message, 'success');
  };

  return (
    <Box ref={rootRef} sx={{ display: 'grid', justifyItems: 'start', gap: 0.5 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        {changes && (
          <Switch
            checked={checked}
            onChange={() => {
              setOpen(checked ? 'off' : 'on');
            }}
            slotProps={{ input: { 'aria-label': label } }}
          />
        )}
        <Typography>{checked ? 'On' : 'Off'}</Typography>
      </Box>
      {checked && pendingId && (
        <Link
          component={NextLink}
          href={`${SWITCH_REQUESTS_PATH}/${pendingId}`}
          variant="body2"
          aria-label={`Waiting for approval to turn off: ${label}`}
        >
          Waiting for approval to turn off
        </Link>
      )}
      {checked && mayAskOff && pendingId === undefined && (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          We couldn’t check whether a request waits. Reload the page to try again.
        </Typography>
      )}
      <ReasonDialog
        open={open === 'off'}
        title="Ask to turn this check off?"
        description={`${label}. It stays on until somebody else approves your request.`}
        confirmLabel="Send request"
        reason="required"
        action={askSwitchOff}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={done('Request sent')}
        fields={() => key}
      />
      <ConfirmDialog
        open={open === 'on'}
        title="Turn this check on?"
        description={`${label}. It applies at once, and turning it off again needs a second person.`}
        confirmLabel="Turn on"
        tone="primary"
        action={turnSwitchOn}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={done('Check turned on')}
      >
        {key}
      </ConfirmDialog>
    </Box>
  );
}
