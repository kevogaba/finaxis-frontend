'use client';

import { usePathname } from 'next/navigation';
import Box from '@mui/material/Box';
import CircularProgress from '@mui/material/CircularProgress';
import Typography from '@mui/material/Typography';
import { PageSkeleton } from '@/components/data-display/page-skeletons';
import { shapeFor } from '@/components/data-display/route-skeleton';
import { DEPOSIT_LISTS } from './deposit-lists';
import { LOAN_LISTS } from './loan-lists';
import { MEMBER_LISTS } from './member-lists';
import { PAYMENT_LISTS } from './payment-lists';
import { SHARE_LISTS } from './share-lists';
import { RAIL_EXPANDED_WIDTH } from './workspace-drawer';

/** Home, and the page that decides whether to show it, have no rail. */
const WITHOUT_RAIL: readonly (string | undefined)[] = ['home', 'start'];

/** The signed-in workspaces, whose pages load inside the shell. */
const WORKSPACES: readonly (string | undefined)[] = [
  'admin',
  'accounting',
  'members',
  'shares',
  'deposits',
  'loans',
  'payments',
  'platform-admin',
  'profile',
  ...WITHOUT_RAIL,
];

/**
 * The first thing a full page load shows, before the session and the context are known. A signed-in
 * page gets the shell's outline with the page's own skeleton in it, so nothing moves when they
 * arrive; signing in and choosing a context have no shell, so they get a centred spinner.
 */
export function AppLoading() {
  const pathname = usePathname();
  const [workspace, section] = pathname.split('/').filter(Boolean);

  if (!WORKSPACES.includes(workspace)) {
    return (
      <Box
        role="status"
        className="flex min-h-dvh flex-col items-center justify-center gap-3"
        aria-live="polite"
      >
        <CircularProgress aria-hidden="true" />
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          Loading…
        </Typography>
      </Box>
    );
  }

  const shape =
    workspace === 'profile'
      ? 'record'
      : workspace === 'members'
        ? // It opens on its register, whose records sit right beneath it.
          shapeFor(pathname, '/members', 'list', MEMBER_LISTS)
        : workspace === 'payments'
          ? shapeFor(pathname, '/payments', 'list', PAYMENT_LISTS)
          : section === undefined
            ? 'overview'
            : shapeFor(
                pathname,
                `/${workspace}/${section}`,
                'list',
                workspace === 'shares'
                  ? SHARE_LISTS
                  : workspace === 'deposits'
                    ? DEPOSIT_LISTS
                    : workspace === 'loans'
                      ? LOAN_LISTS
                      : [],
              );
  return (
    <Box sx={{ display: 'flex', minHeight: '100dvh', bgcolor: 'background.default' }}>
      {!WITHOUT_RAIL.includes(workspace) && (
        <Box
          sx={{
            display: { xs: 'none', md: 'block' },
            width: RAIL_EXPANDED_WIDTH,
            flexShrink: 0,
            bgcolor: 'brand.navy',
          }}
        />
      )}
      <Box sx={{ flexGrow: 1, minWidth: 0 }}>
        <Box
          sx={{ height: 69, bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider' }}
        />
        <Box sx={{ px: { xs: 3.5, md: 6 }, pt: 5, pb: 4 }}>
          <PageSkeleton shape={shape} />
        </Box>
      </Box>
    </Box>
  );
}
