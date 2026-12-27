import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { PageStack } from '@/components/data-display/page-stack';
import { ProblemList } from '@/components/data-display/problem-list';
import { SectionCard } from '@/components/data-display/section-card';
import type { JournalPreviewResult } from '../journal-contract';
import { journalProblemMessage } from '../journal-failures';
import { JournalLinesTable } from './journal-lines-table';

interface JournalPreviewProps {
  /** `DRAFT` or `PENDING_APPROVAL`: the two the platform previews. */
  status: string;
  preview: JournalPreviewResult;
}

/**
 * Whether the journal could be posted as things stand now, and for a settlement the lines posting
 * would write: the carrying value it clears and the realised gain or loss nobody entered.
 */
export function JournalPreview({ status, preview }: JournalPreviewProps) {
  const { lines, problems, functionalCurrencyCode } = preview;
  const ready = problems.length === 0;
  const settles = lines.some((line) => line.settlesAtCarrying || line.addedOnPosting);
  return (
    <PageStack>
      <SectionCard title="Checks">
        <Box sx={{ p: 4, display: 'grid', gap: 3 }}>
          <Typography variant="body2">
            {ready
              ? 'As things stand now, this journal can be posted.'
              : status === 'DRAFT'
                ? 'As things stand now, this journal could not be posted. Put these right first.'
                : 'Approving this journal now would be refused.'}
          </Typography>
          {!ready && <ProblemList messages={problems.map(journalProblemMessage)} />}
        </Box>
      </SectionCard>
      {ready && settles && (
        <SectionCard title="What posting it writes">
          <Box sx={{ p: 4 }}>
            <JournalLinesTable
              lines={lines}
              functionalCurrency={functionalCurrencyCode}
              label="Lines as they will post"
            />
          </Box>
        </SectionCard>
      )}
    </PageStack>
  );
}
