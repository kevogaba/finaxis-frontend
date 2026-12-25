import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import NextLink from '@/components/navigation/next-link';
import type { HomeModule } from '../tenant-modules';
import { readWaitingWork } from '../waiting-work';

export const WAITING_FAILED = "Couldn't load waiting work";

/** The card's one line: the work waiting for the person, or what the module is for. */
export async function WaitingLine({ id, description }: Pick<HomeModule, 'id' | 'description'>) {
  const work = await readWaitingWork(id);
  if (work.kind === 'failed') return WAITING_FAILED;
  if (work.kind === 'none') return description;
  return (
    <Box component="span" sx={{ color: 'warning.main', fontWeight: 600 }}>
      {work.text}
    </Box>
  );
}

/** The way to that work, first in the open card. */
export async function WaitingAction({ id }: Pick<HomeModule, 'id'>) {
  const work = await readWaitingWork(id);
  if (work.kind !== 'waiting') return null;
  return (
    <Link
      component={NextLink}
      href={work.action.href}
      underline="hover"
      sx={{
        display: 'flex',
        alignItems: 'center',
        minHeight: 44,
        borderTop: 1,
        borderColor: 'divider',
        typography: 'body2',
        fontWeight: 600,
        color: 'warning.main',
      }}
    >
      {work.action.label}
    </Link>
  );
}
