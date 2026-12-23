'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import MoreVert from '@mui/icons-material/MoreVert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import NextLink from '@/components/navigation/next-link';
import { focusRecordTitle } from './focus-record-title';

/** One header action: a link, or a client callback (which usually opens a dialog). */
export type HeaderAction = {
  id: string;
  label: string;
  /** Ends or undoes the record: red, and last in the menu. */
  danger?: boolean;
} & ({ href: string; onSelect?: undefined } | { onSelect: () => void; href?: undefined });

interface HeaderActionsProps {
  /** What the actions act on; names the menu, e.g. `More actions for January 2027`. */
  subject: string;
  /** The next step in the record's life: the page's one filled button. */
  primary?: HeaderAction | null;
  /** Its counterpart (Reject beside Approve) or Edit: outlined. */
  secondary?: HeaderAction | null;
  /** Everything else. Dangerous actions are moved to the end, after a divider. */
  more?: readonly HeaderAction[];
}

/** WCAG 2.5.5: header controls are at least 44 px high. */
const TARGET = 44;

/**
 * The only way a page header shows actions (docs/ui-patterns.md): at most one filled button, one
 * outlined button and a "More actions" menu. Pass only actions the person can take now: there is
 * no disabled state, and a reason worth telling goes in `RecordHero`'s `note`. When a single
 * action is all there is, it is a button rather than a menu of one.
 *
 * Focus: a dialog opened from the menu returns focus to the menu button, and when an action
 * removes its own trigger the focus moves to the first remaining action, or the page title.
 */
export function HeaderActions({
  subject,
  primary = null,
  secondary = null,
  more = [],
}: HeaderActionsProps) {
  const menuId = useId();
  const buttonId = useId();
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const triggerRef = useRef<HTMLElement | null>(null);

  const alone = !primary && !secondary && more.length === 1 ? more[0] : undefined;
  const outlined = secondary ?? alone ?? null;
  const items = alone
    ? []
    : [...more].sort((a, b) => Number(a.danger === true) - Number(b.danger === true));
  const firstDanger = items.findIndex((item) => item.danger);
  const signature = [primary, outlined, ...items].map((item) => item?.id ?? '').join(',');

  useEffect(() => {
    const trigger = triggerRef.current;
    // The action is over either way, so nothing later moves the focus on its account.
    triggerRef.current = null;
    // A trigger that is still there gets its focus back from the dialog itself.
    if (!trigger || trigger.isConnected || !focusIsLost()) return;
    const next = rootRef.current?.querySelector<HTMLElement>('a, button');
    if (next) next.focus();
    else focusRecordTitle();
  }, [signature]);

  // An action that leaves none (Close branch) unmounts this component instead.
  useEffect(() => {
    const trigger = triggerRef;
    return () => {
      if (trigger.current && focusIsLost()) focusRecordTitle();
    };
  }, []);

  if (!primary && !outlined && items.length === 0) return null;

  const select = (action: HeaderAction, trigger: HTMLElement | null) => {
    triggerRef.current = trigger;
    action.onSelect?.();
  };
  const selectFromMenu = (action: HeaderAction) => {
    // The menu closes first, so the dialog this opens records the menu button, not a menu item
    // that is about to unmount, as the place to return focus to.
    flushSync(() => {
      setOpen(false);
    });
    menuButtonRef.current?.focus();
    select(action, menuButtonRef.current);
  };
  return (
    <Box
      ref={rootRef}
      data-header-actions=""
      sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}
    >
      {outlined && <ActionButton action={outlined} variant="outlined" onSelect={select} />}
      {primary && <ActionButton action={primary} variant="contained" onSelect={select} />}
      {items.length > 0 && (
        <>
          <IconButton
            ref={menuButtonRef}
            id={buttonId}
            aria-label={`More actions for ${subject}`}
            aria-haspopup="menu"
            aria-controls={open ? menuId : undefined}
            aria-expanded={open}
            onClick={(event) => {
              setAnchor(event.currentTarget);
              setOpen(true);
            }}
            sx={{
              width: TARGET,
              height: TARGET,
              border: 1,
              borderColor: 'controlBorder',
              borderRadius: 1,
              color: 'text.primary',
            }}
          >
            <MoreVert />
          </IconButton>
          <Menu
            id={menuId}
            anchorEl={anchor}
            open={open}
            onClose={() => {
              setOpen(false);
            }}
            anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
            transformOrigin={{ vertical: 'top', horizontal: 'right' }}
            slotProps={{ list: { 'aria-labelledby': buttonId }, paper: { sx: { minWidth: 200 } } }}
          >
            {items.flatMap((item, index) => {
              // Both breakpoints: MUI drops a menu item's minimum height from `sm` up.
              const sx = {
                minHeight: { xs: TARGET, sm: TARGET },
                color: item.danger ? 'error.main' : undefined,
              };
              const entry =
                item.href === undefined ? (
                  <MenuItem
                    key={item.id}
                    sx={sx}
                    onClick={() => {
                      selectFromMenu(item);
                    }}
                  >
                    {item.label}
                  </MenuItem>
                ) : (
                  <MenuItem
                    key={item.id}
                    sx={sx}
                    component={NextLink}
                    href={item.href}
                    onClick={() => {
                      setOpen(false);
                    }}
                  >
                    {item.label}
                  </MenuItem>
                );
              return index === firstDanger && index > 0
                ? [<Divider key="divider" />, entry]
                : [entry];
            })}
          </Menu>
        </>
      )}
    </Box>
  );
}

function ActionButton({
  action,
  variant,
  onSelect,
}: {
  action: HeaderAction;
  variant: 'contained' | 'outlined';
  onSelect: (action: HeaderAction, trigger: HTMLElement) => void;
}) {
  const look = {
    variant,
    color: action.danger ? 'error' : 'primary',
    sx: { minHeight: TARGET, whiteSpace: 'nowrap' },
  } as const;
  return action.href === undefined ? (
    <Button
      {...look}
      onClick={(event) => {
        onSelect(action, event.currentTarget);
      }}
    >
      {action.label}
    </Button>
  ) : (
    <Button {...look} component={NextLink} href={action.href}>
      {action.label}
    </Button>
  );
}

/** Focus sits nowhere useful: on the page itself, or in the dialog that is closing. */
function focusIsLost(): boolean {
  const active = document.activeElement;
  return !active || active === document.body || active.closest('[role$="dialog"]') !== null;
}
