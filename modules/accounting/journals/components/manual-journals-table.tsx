import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { TruncatedText } from '@/components/data-display/truncated-text';
import { formatBusinessDate, shortId } from '@/lib/format';
import type { ManualJournalSummary } from '../journal-contract';
import { JournalStatusChip } from './journal-status-chip';

const TITLE_MAX_WIDTH = 280;
const REFERENCE_MAX_WIDTH = 180;

/** The branch a journal names: its name, a short id when the name is unknown, else All branches. */
function branchLabel(branchId: string | null, names: ReadonlyMap<string, string>): string {
  if (branchId === null) return 'All branches';
  return names.get(branchId) ?? `Branch ${shortId(branchId)}`;
}

interface ManualJournalsTableProps {
  journals: readonly ManualJournalSummary[];
  /** Branch names by id (`resolveBranchNames`); an id not in it shows a short id. */
  branchNames: ReadonlyMap<string, string>;
  /** Plain text under a journal's Branch cell, keyed by journal id. */
  hints?: ReadonlyMap<string, string>;
  /** Names the table for assistive technology. */
  caption?: string;
}

/**
 * The manual journal list, one cursor page at a time, newest first. Server Component: the title
 * links to the record and nothing here needs the browser. The region scrolls sideways at 375 px.
 */
export function ManualJournalsTable({
  journals,
  branchNames,
  hints,
  caption = 'Manual journals',
}: ManualJournalsTableProps) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label={`${caption} table`}
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label={caption} sx={{ minWidth: 880 }}>
        <TableHead>
          <TableRow>
            <TableCell>Title</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Posting date</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell>Reference</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {journals.map((journal) => {
            const hint = hints?.get(journal.id);
            return (
              <TableRow key={journal.id}>
                <TableCell>
                  <Link
                    component={NextLink}
                    href={`/accounting/manual-journals/${journal.id}`}
                    variant="body2"
                    sx={{ display: 'block', maxWidth: TITLE_MAX_WIDTH, fontWeight: 700 }}
                  >
                    <TruncatedText value={journal.title} maxWidth={TITLE_MAX_WIDTH} />
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell>
                  <JournalStatusChip status={journal.status} />
                </TableCell>
                <TableCell>
                  <Typography variant="body2" component="span">
                    {journal.postingDate === null
                      ? 'Not set'
                      : formatBusinessDate(journal.postingDate, 'short')}
                  </Typography>
                </TableCell>
                <TableCell>
                  <Typography variant="body2" component="span" sx={{ display: 'block' }}>
                    {branchLabel(journal.branchId, branchNames)}
                  </Typography>
                  {hint && (
                    <Typography
                      variant="caption"
                      sx={{ color: 'text.secondary', display: 'block' }}
                    >
                      {hint}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>
                  {journal.externalReference === null ? (
                    '—'
                  ) : (
                    <TruncatedText
                      value={journal.externalReference}
                      maxWidth={REFERENCE_MAX_WIDTH}
                    />
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
