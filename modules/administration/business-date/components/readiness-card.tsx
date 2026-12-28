import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import type { PermissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip, type StatusTone } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import type { ProblemView } from '@/lib/api/problem';
import type { CobReadiness, CobReadinessCheck } from '../business-date-contract';
import { whereToSettle } from '../readiness-links';
import { readinessGroups, readinessLabel } from '../readiness-rules';

const RESULT: Record<string, { label: string; tone: StatusTone }> = {
  PASS: { label: 'Done', tone: 'success' },
  WARN: { label: 'Look', tone: 'warning' },
  FAIL: { label: 'To do', tone: 'error' },
};

function Check({ check, holder }: { check: CobReadinessCheck; holder: PermissionHolder }) {
  const result = RESULT[check.status];
  const place = check.status === 'PASS' ? null : whereToSettle(check.code, holder);
  return (
    <Box
      component="li"
      sx={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 3,
        px: 4,
        py: 2.5,
        borderBottom: 1,
        borderColor: 'divider',
        '&:last-of-type': { borderBottom: 0 },
      }}
    >
      {result && <StatusChip value={check.status} label={result.label} tone={result.tone} />}
      <Typography variant="body2" sx={{ flex: '1 1 240px', minWidth: 0, overflowWrap: 'anywhere' }}>
        {readinessLabel(check)}
      </Typography>
      {place && (
        <Link component={NextLink} href={place.href} variant="body2" underline="always">
          {place.label}
        </Link>
      )}
    </Box>
  );
}

/** What the end of the day depends on (BG-21, platform #582): what still holds it open, with where
 * to settle it, then what is only worth knowing, then what is done. */
export function ReadinessCard({
  readiness,
  problem,
  holder,
}: {
  readiness: CobReadiness | null;
  problem?: ProblemView;
  holder: PermissionHolder;
}) {
  return (
    <SectionCard
      title="Close-of-business readiness"
      description="The day ends once nothing is left to do, or once a colleague agrees to end it anyway."
      actions={
        readiness && (
          <StatusChip
            value={readiness.ready ? 'READY' : 'NOT_READY'}
            label={readiness.ready ? 'Ready' : 'Not ready'}
            tone={readiness.ready ? 'success' : 'warning'}
          />
        )
      }
    >
      {!readiness
        ? problem && <ErrorState problem={problem} />
        : readinessGroups(readiness.checks).map(({ title, checks }) => (
            <Box key={title} component="section" aria-label={title}>
              <Typography
                component="h3"
                variant="subtitle2"
                sx={{ px: 4, py: 2, bgcolor: 'action.hover' }}
              >
                {title}
              </Typography>
              <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
                {checks.map((check) => (
                  <Check key={check.code} check={check} holder={holder} />
                ))}
              </Box>
            </Box>
          ))}
    </SectionCard>
  );
}
