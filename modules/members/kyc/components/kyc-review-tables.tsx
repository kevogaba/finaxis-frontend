import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate, formatInstant } from '@/lib/format';
import type { KycReview, QueuedReview } from '../kyc-contract';
import { kycReviewsHref } from '../kyc-query';
import { outcomeLabel } from '../kyc-rules';

interface People {
  /** Names who an id is: the platform names nobody (MG-22). */
  person: (id: string) => string;
  timeZone: string;
}

/** Who did something and when, or a dash while nobody has. */
function By({ who, at, person, timeZone }: People & { who: string | null; at: string | null }) {
  if (who === null || at === null) return '—';
  return (
    <>
      {person(who)}
      <Box
        component="span"
        sx={{ display: 'block', color: 'text.secondary', whiteSpace: 'nowrap' }}
      >
        {formatInstant(at, timeZone).date}
      </Box>
    </>
  );
}

/** Reviews of many members that are still to be done, the earliest due first. */
export function KycQueueTable({
  reviews,
  ...people
}: People & { reviews: readonly QueuedReview[] }) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="KYC reviews table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="KYC reviews" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Member</TableCell>
            <TableCell>Member number</TableCell>
            <TableCell>Due</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Submitted by</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {reviews.map((review) => (
            <TableRow key={review.id}>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>
                <Link
                  component={NextLink}
                  href={kycReviewsHref(review.memberId)}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  {review.displayName}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell sx={{ fontFamily: 'monospace' }}>{review.memberNumber ?? '—'}</TableCell>
              <TableCell>
                <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}>
                  <Box component="span" sx={{ whiteSpace: 'nowrap' }}>
                    {formatBusinessDate(review.dueOn, 'short')}
                  </Box>
                  {review.overdue && <StatusChip value="OVERDUE" tone="error" />}
                </Box>
              </TableCell>
              <TableCell>
                <StatusChip value={review.status} />
              </TableCell>
              <TableCell>
                <By who={review.submittedBy} at={review.submittedAt} {...people} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/** One member's reviews, the newest first. */
export function MemberReviewsTable({
  reviews,
  ...people
}: People & { reviews: readonly KycReview[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="KYC reviews table">
      <Table aria-label="KYC reviews" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Due</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Submitted by</TableCell>
            <TableCell>Approved by</TableCell>
            <TableCell>Result</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {reviews.map((review) => (
            <TableRow key={review.id}>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatBusinessDate(review.dueOn, 'short')}
              </TableCell>
              <TableCell>
                <StatusChip value={review.status} />
              </TableCell>
              <TableCell>
                <By who={review.submittedBy} at={review.submittedAt} {...people} />
              </TableCell>
              <TableCell>
                <By who={review.decidedBy} at={review.decidedAt} {...people} />
              </TableCell>
              <TableCell>{outcomeLabel(review.outcome)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
