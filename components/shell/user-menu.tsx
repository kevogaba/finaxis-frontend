'use client';

import { useId, useState } from 'react';
import type { MouseEvent, SyntheticEvent } from 'react';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Divider from '@mui/material/Divider';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Typography from '@mui/material/Typography';
import PersonOutlined from '@mui/icons-material/PersonOutlined';
import KeyboardArrowDownOutlined from '@mui/icons-material/KeyboardArrowDownOutlined';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedChangesGuard } from '@/components/navigation/unsaved-changes';
import type { FinaxisUser } from '@/auth/auth.types';
import { initialsOf } from './initials';

interface UserMenuProps {
  user: FinaxisUser;
}

export function UserMenu({ user }: UserMenuProps) {
  const [anchorEl, setAnchorEl] = useState<HTMLElement | null>(null);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const { guard } = useUnsavedChangesGuard();
  const menuId = useId();
  const open = Boolean(anchorEl);
  // WCAG 2.5.3: the accessible name contains the visible text, in order. The avatar shows the
  // initials unless there is a picture, and the name and email show from `xl` up.
  const label = [!user.image && initialsOf(user.name), user.name, user.email]
    .filter(Boolean)
    .join(' ');

  const handleOpen = (event: MouseEvent<HTMLElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  return (
    <>
      <Button
        aria-label={label}
        aria-controls={open ? menuId : undefined}
        aria-haspopup="true"
        aria-expanded={open ? 'true' : undefined}
        onClick={handleOpen}
        color="inherit"
        sx={{ gap: 2.5, px: 1, height: 46, minWidth: 0 }}
      >
        {/* A fixed 38 px circle, so its initials are fixed too: at 200% text two letters in rem
            outgrow it and are clipped (WCAG 1.4.4). The button's name carries the full name. */}
        <Avatar src={user.image} sx={{ width: 38, height: 38, fontSize: 13 }}>
          {!user.image && initialsOf(user.name)}
        </Avatar>{' '}
        <Box
          component="span"
          sx={{
            // Layer 12, Ruling 1: the name and email give way below `xl`, so the bell, the
            // business date and the organisation fit between 1200 and 1535 px. The avatar and the
            // button's accessible name (the user's name) stay at every width.
            display: { xs: 'none', xl: 'flex' },
            flexDirection: 'column',
            alignItems: 'flex-start',
            minWidth: 0,
            textAlign: 'left',
          }}
        >
          <Typography
            component="span"
            variant="subtitle2"
            noWrap
            sx={{ fontWeight: 700, maxWidth: 180 }}
          >
            {user.name}
          </Typography>{' '}
          <Typography
            component="span"
            variant="caption"
            noWrap
            sx={{ color: 'text.secondary', maxWidth: 180 }}
          >
            {user.email}
          </Typography>
        </Box>
        <KeyboardArrowDownOutlined fontSize="small" aria-hidden="true" />
      </Button>
      <Menu id={menuId} anchorEl={anchorEl} open={open} onClose={handleClose}>
        <Box sx={{ px: 2, py: 1, minWidth: 220 }}>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            Signed in as
          </Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {user.name}
          </Typography>
          <Typography variant="caption" sx={{ color: 'text.secondary' }}>
            {user.email}
          </Typography>
        </Box>
        <Divider />
        <MenuItem component={NextLink} href="/profile" onClick={handleClose}>
          <PersonOutlined fontSize="small" sx={{ mr: 1.5 }} />
          View profile
        </MenuItem>
        <Divider />
        <Box
          component="form"
          method="POST"
          action="/api/auth/logout"
          sx={{ px: 1, py: 0.5 }}
          onSubmit={(event: SyntheticEvent<HTMLFormElement>) => {
            // With unsaved changes, `submit()` below runs once the person confirms; it raises no
            // second submit event. With none it runs at once, as the native submission did.
            event.preventDefault();
            const form = event.currentTarget;
            // Disabling the submit button must happen in onSubmit, not
            // onClick: a browser's native form-submission algorithm checks
            // whether the submitter is disabled as part of the click's
            // activation behavior, *before* the submit event fires. Setting
            // this state in onClick disables the button synchronously within
            // that same click dispatch, which makes Chromium (and other
            // browsers) silently cancel the submission — the button visibly
            // shows "Signing out…" forever and no request ever reaches
            // /api/auth/logout. jsdom-based unit tests don't reproduce this
            // spec behavior, so this only surfaces in a real browser (see
            // e2e/keycloak-smoke.spec.ts).
            guard(
              () => {
                setIsSigningOut(true);
                form.submit();
              },
              { unloads: true },
            );
          }}
        >
          <Button
            type="submit"
            fullWidth
            color="error"
            disabled={isSigningOut}
            startIcon={isSigningOut ? <CircularProgress size={16} color="inherit" /> : undefined}
            sx={{ justifyContent: 'flex-start', textTransform: 'none' }}
          >
            {isSigningOut ? 'Signing out…' : 'Log out'}
          </Button>
        </Box>
      </Menu>
    </>
  );
}
