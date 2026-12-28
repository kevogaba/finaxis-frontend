'use client';

import type { ReactNode } from 'react';
import Accordion from '@mui/material/Accordion';
import AccordionDetails from '@mui/material/AccordionDetails';
import AccordionSummary from '@mui/material/AccordionSummary';
import Typography from '@mui/material/Typography';
import ExpandMoreOutlined from '@mui/icons-material/ExpandMoreOutlined';

/** One revision, its header and lines already rendered by the Server Component that reads them. */
export interface RevisionView {
  key: string;
  number: number;
  /** The amendment's instant, already formatted for the organisation's zone. */
  amendedAt: string;
  /** Who amended it (a maker, always), as this reader reads it. */
  amendedBy: string;
  header: ReactNode;
  lines: ReactNode;
}

interface JournalRevisionsProps {
  revisions: readonly RevisionView[];
}

/**
 * The revisions tab's accordions: one per amendment, oldest first, each summarised as
 * "Revision <n> · <when> · <who>" and opening onto its header and lines. A client wrapper only for
 * the disclosure; the children are rendered on the server.
 */
export function JournalRevisions({ revisions }: JournalRevisionsProps) {
  return (
    <div>
      {revisions.map((revision) => (
        <Accordion key={revision.key} disableGutters variant="outlined">
          <AccordionSummary expandIcon={<ExpandMoreOutlined />}>
            <Typography component="span" variant="body2" sx={{ fontWeight: 700 }}>
              {`Revision ${revision.number} · ${revision.amendedAt} · ${revision.amendedBy}`}
            </Typography>
          </AccordionSummary>
          <AccordionDetails>
            {revision.header}
            {revision.lines}
          </AccordionDetails>
        </Accordion>
      ))}
    </div>
  );
}
