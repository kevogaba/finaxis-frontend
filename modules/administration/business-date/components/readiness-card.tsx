import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip, type StatusTone } from '@/components/data-display/status-chip';
import type { ProblemView } from '@/lib/api/problem';
import type { CobReadiness } from '../business-date-contract';
import { readinessLabel } from '../readiness-rules';

const RESULT: Record<string, { label: string; tone: StatusTone }> = {
  PASS: { label: 'Pass', tone: 'success' },
  WARN: { label: 'Warn', tone: 'warning' },
  FAIL: { label: 'Fail', tone: 'error' },
};

/** The platform's close-of-business readiness (BG-21): every check with its result and severity.
 * Advice only: starting is never refused. The words carry the meaning, the chip tone repeats it. */
export function ReadinessCard({
  readiness,
  problem,
}: {
  readiness: CobReadiness | null;
  problem?: ProblemView;
}) {
  return (
    <SectionCard
      title="Close-of-business readiness"
      description="Checks to look at before starting close of business. Automatic advance waits while a blocking check fails."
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
      {!readiness ? (
        problem && <ErrorState problem={problem} />
      ) : (
        <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {readiness.checks.map((check) => {
            const result = RESULT[check.status];
            return (
              <Box
                component="li"
                key={check.code}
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
                {result && (
                  <StatusChip value={check.status} label={result.label} tone={result.tone} />
                )}
                <Typography variant="body2" sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                  {readinessLabel(check)}
                </Typography>
                <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                  · {check.severity === 'BLOCKING' ? 'blocking' : 'advisory'}
                </Typography>
              </Box>
            );
          })}
        </Box>
      )}
    </SectionCard>
  );
}
