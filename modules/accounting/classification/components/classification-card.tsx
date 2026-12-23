import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { DescriptionList } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import type { Loaded } from '@/lib/api/load';
import { CLASSIFICATION_SCHEMES, labelFor } from '../../reference-data';
import type { Classification } from '../classification-contract';
import { formTitle, lineLabel } from '../classification-rules';

interface ClassificationCardProps {
  held: Loaded<readonly Classification[]>;
  /** The required schemes with no line in force, or why they couldn't be read. */
  missing: Loaded<readonly string[]>;
  /** Undefined when the reader can't change the lines. */
  editHref?: string;
}

/** An account's reporting lines on its record. Server Component. */
export function ClassificationCard({ held, missing, editHref }: ClassificationCardProps) {
  return (
    <SectionCard
      title="Reporting lines"
      actions={
        editHref && held.ok ? (
          <Button component={NextLink} href={editHref} variant="outlined" size="small">
            Change reporting lines
          </Button>
        ) : undefined
      }
    >
      {!held.ok ? (
        <ErrorState problem={held.problem} />
      ) : (
        <>
          {!missing.ok && (
            <>
              <Typography sx={{ px: 4.5, pt: 4 }}>
                We couldn&apos;t check which lines your regulatory pack requires.
              </Typography>
              <ErrorState problem={missing.problem} />
            </>
          )}
          {missing.ok && missing.value.length > 0 && (
            <Alert severity="warning" sx={{ mx: 4.5, mt: 4 }}>
              Your regulatory pack requires a line here:{' '}
              {missing.value.map((scheme) => labelFor(CLASSIFICATION_SCHEMES, scheme)).join(', ')}.
            </Alert>
          )}
          {held.value.length === 0 ? (
            <Typography sx={{ px: 4.5, py: 4, color: 'text.secondary' }}>
              This account isn&apos;t on any statement or return yet.
            </Typography>
          ) : (
            <DescriptionList
              items={held.value.map((row) => ({
                label: formTitle(row.scheme, row.statementCode),
                value: (
                  <Box component="span">
                    {row.lineCode} · {lineLabel(row.labels, row.lineCode)}
                    {!row.inForce && (
                      <Typography
                        component="span"
                        variant="body2"
                        sx={{ display: 'block', color: 'text.secondary' }}
                      >
                        No longer in force. It is removed the next time the lines are saved.
                      </Typography>
                    )}
                  </Box>
                ),
              }))}
            />
          )}
        </>
      )}
    </SectionCard>
  );
}
