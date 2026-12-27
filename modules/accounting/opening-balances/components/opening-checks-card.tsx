import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';
import type { OpeningProblem } from '../opening-contract';
import { openingProblemMessage } from '../opening-failures';
import { lineProblemMessage } from '../opening-problems';
import { RowProblemsTable } from './row-problems-table';

const LISTED_LINES = 20;

const SENTENCES = {
  DRAFT: {
    ready: 'These can be submitted for approval as they are.',
    not: 'Submitting them now would be refused. Correct these first.',
  },
  PENDING_APPROVAL: {
    ready: 'These can be approved as they are.',
    not: 'Approving them now would be refused. Reject them, or have the cause put right first.',
  },
};

interface OpeningChecksCardProps {
  /** `DRAFT` or `PENDING_APPROVAL`: the two the platform checks. */
  status: string;
  problems: readonly OpeningProblem[];
}

/** Everything the next step would be refused for as things stand now, so it is put right in one go. */
export function OpeningChecksCard({ status, problems }: OpeningChecksCardProps) {
  const sentences = status === 'DRAFT' ? SENTENCES.DRAFT : SENTENCES.PENDING_APPROVAL;
  const ofBatch = problems.filter((problem) => problem.lineNumber === null);
  const ofLines = problems.flatMap(({ code, lineNumber }) =>
    lineNumber === null ? [] : [{ row: lineNumber, message: lineProblemMessage(code) }],
  );
  return (
    <SectionCard title="Checks">
      <Box sx={{ p: 4, display: 'grid', gap: 3 }}>
        <Typography variant="body2">
          {problems.length === 0 ? sentences.ready : sentences.not}
        </Typography>
        {ofBatch.length > 0 && (
          <Box
            component="ul"
            aria-label="What stands in the way"
            sx={{ listStyle: 'disc', m: 0, pl: 5, display: 'grid', gap: 1 }}
          >
            {ofBatch.map(({ code }) => (
              <Typography key={code} component="li" variant="body2">
                {openingProblemMessage(code)}
              </Typography>
            ))}
          </Box>
        )}
        {ofLines.length > 0 && (
          <RowProblemsTable
            rowLabel="Line"
            problems={ofLines.slice(0, LISTED_LINES)}
            more={Math.max(0, ofLines.length - LISTED_LINES)}
          />
        )}
      </Box>
    </SectionCard>
  );
}
