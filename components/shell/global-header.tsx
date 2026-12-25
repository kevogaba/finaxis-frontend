'use client';

import type { ReactNode } from 'react';
import AppBar from '@mui/material/AppBar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import DomainOutlined from '@mui/icons-material/DomainOutlined';
import KeyboardArrowDownOutlined from '@mui/icons-material/KeyboardArrowDownOutlined';
import MenuOutlined from '@mui/icons-material/MenuOutlined';
import { useUnsavedChangesGuard } from '@/components/navigation/unsaved-changes';
import type { FinaxisUser } from '@/auth/auth.types';
import { FinaxisLogo } from '@/components/branding/finaxis-logo';
import type { TenantModuleId } from '@/modules/home/tenant-modules';
import { AppSwitcher } from './app-switcher';
import { ThemeModeMenu } from './theme-mode-menu';
import { UserMenu } from './user-menu';
import { useApplicationContext } from './organization-context';
import type { Workspace } from './workspace';

interface GlobalHeaderProps {
  user: FinaxisUser;
  platformOrganisationId: string;
  /** The workspace the pathname resolves to (`resolveWorkspace`), shown in the switcher. */
  workspace: Workspace;
  /** The modules the user can open a page of: the switcher's tiles. */
  openModules: readonly TenantModuleId[];
  onOpenNavigation: () => void;
  onOpenContextSwitcher: () => void;
  /** App-bar business date chip (spec §8); absent when the workspace or permission excludes it. */
  businessDate?: ReactNode;
  /** Workspace-specific notifications slot (spec §8), populated by later PRs. */
  notifications?: ReactNode;
  /** Workspace search (BG-19): the institution workspace's, absent elsewhere. */
  search?: ReactNode;
}

/** 68 px app bar (prototype `.topbar`): workspace, context, then global controls. */
export function GlobalHeader({
  user,
  platformOrganisationId,
  workspace,
  openModules,
  onOpenNavigation,
  onOpenContextSwitcher,
  businessDate,
  notifications,
  search,
}: GlobalHeaderProps) {
  const { organization, branch } = useApplicationContext();
  const { guard } = useUnsavedChangesGuard();
  const openContextSwitcher = () => {
    guard(onOpenContextSwitcher);
  };

  return (
    <AppBar position="sticky">
      <Toolbar
        disableGutters
        sx={{
          minHeight: 68,
          height: 68,
          // Tighter below `sm`, where the search icon makes the bar one control fuller.
          gap: { xs: 0.5, sm: 3 },
          px: { xs: 2.5, md: 4.5 },
          // The header's controls are fixed-size (42 px buttons), so their icons are too: an icon
          // sized in rem outgrows its button and crowds the next one at 200% text (WCAG 1.4.4).
          // These are MUI's medium (24 px) and small (20 px) icons at the theme's 13/14 type scale.
          '& .MuiSvgIcon-fontSizeMedium': { fontSize: '22.3px' },
          '& .MuiSvgIcon-fontSizeSmall': { fontSize: '18.6px' },
        }}
      >
        {workspace.id === 'home' ? (
          // Home has no rail to open or to carry the brand, and names no module to switch from.
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0, pl: 1 }}>
            <FinaxisLogo size={32} />
            <Typography
              component="span"
              variant="h5"
              sx={{ display: { xs: 'none', sm: 'block' }, fontWeight: 700 }}
            >
              Finaxis
            </Typography>
          </Box>
        ) : (
          <>
            <IconButton
              aria-label="Open navigation"
              onClick={onOpenNavigation}
              sx={{ display: { md: 'none' } }}
            >
              <MenuOutlined />
            </IconButton>

            <AppSwitcher
              trigger="label"
              moduleName={workspace.name}
              currentModuleId={workspace.id}
              platformOrganisationId={platformOrganisationId}
              onOpenContextSwitcher={openContextSwitcher}
              openModules={openModules}
            />
          </>
        )}

        <Button
          onClick={openContextSwitcher}
          aria-haspopup="dialog"
          color="inherit"
          // Its name contains the visible words, in order (WCAG 2.5.3); the two names are separate
          // spans, so the space between them is a text node, or the visible text reads as one word.
          aria-label={`Switch organisation or branch. Current: ${organization.name}, ${branch?.name ?? 'All branches'}`}
          sx={{ minWidth: 0, height: 46, gap: 2.5, px: 2, color: 'text.primary' }}
        >
          <DomainOutlined aria-hidden="true" />
          <Box
            component="span"
            sx={{
              display: { xs: 'none', md: 'flex' },
              flexDirection: 'column',
              alignItems: 'flex-start',
              minWidth: 0,
              maxWidth: { md: 160, lg: 260 },
              textAlign: 'left',
            }}
          >
            <Typography
              component="span"
              variant="subtitle2"
              noWrap
              sx={{ fontWeight: 700, maxWidth: '100%' }}
            >
              {organization.name}
            </Typography>{' '}
            <Typography
              component="span"
              variant="caption"
              noWrap
              sx={{ color: 'text.secondary', maxWidth: '100%' }}
            >
              {branch?.name ?? 'All branches'}
            </Typography>
          </Box>
          <KeyboardArrowDownOutlined fontSize="small" aria-hidden="true" />
        </Button>

        <Box sx={{ flexGrow: 1 }} />

        {search}

        {/* Hides below `lg`. Above it, the chip's own label ellipsizes the date/"Business date"
            prefix first and keeps the status word (Open/Closing/Closed) fully visible — see
            business-date-chip.tsx (layer-07 visual pass, WCAG 1.4.1). */}
        {businessDate && (
          <Box sx={{ display: { xs: 'none', lg: 'flex' }, minWidth: 0 }}>{businessDate}</Box>
        )}

        <Stack direction="row" sx={{ alignItems: 'center', gap: 0.75, flexShrink: 0 }}>
          <AppSwitcher
            trigger="icon"
            currentModuleId={workspace.id}
            platformOrganisationId={platformOrganisationId}
            onOpenContextSwitcher={openContextSwitcher}
            openModules={openModules}
          />
          {notifications}
          <ThemeModeMenu />
          <UserMenu user={user} />
        </Stack>
      </Toolbar>
    </AppBar>
  );
}
