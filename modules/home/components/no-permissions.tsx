import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import KeyOutlined from '@mui/icons-material/KeyOutlined';
import NextLink from '@/components/navigation/next-link';
import { START_PATH } from '../landing';
import { CheckAgainButton } from './check-again-button';
import { ModuleIcon } from './module-icon';

/** For someone who signed in before anyone gave them permissions: what to do, and what to say. */
export function NoPermissions({
  organisationName,
  email,
  canSwitch,
}: {
  organisationName: string;
  email: string;
  /** They have another organisation or branch, where they may have permissions. */
  canSwitch: boolean;
}) {
  return (
    <Paper
      component="section"
      aria-labelledby="no-permissions-heading"
      sx={{ maxWidth: 640, p: 5, display: 'grid', gap: 4 }}
    >
      <ModuleIcon icon={KeyOutlined} />
      <Box sx={{ display: 'grid', gap: 2 }}>
        <Typography id="no-permissions-heading" component="h2" variant="h4">
          You&apos;re signed in. You just need permissions.
        </Typography>
        <Typography>
          Nobody has given you permissions at {organisationName} yet, so there&apos;s nothing to
          open. Ask your SACCO&apos;s administrator to assign them. Your modules will then appear
          here.
        </Typography>
      </Box>
      {email && (
        <Typography
          sx={{ p: 3, borderRadius: 1, bgcolor: 'surfaces.secondary', overflowWrap: 'anywhere' }}
        >
          Tell them you sign in as <strong>{email}</strong>.
        </Typography>
      )}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
        <CheckAgainButton />
        {canSwitch && (
          <Button
            component={NextLink}
            href={`/select-context?next=${START_PATH}`}
            variant="outlined"
          >
            Switch organisation or branch
          </Button>
        )}
      </Box>
    </Paper>
  );
}
