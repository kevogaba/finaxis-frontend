import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import { TruncatedText } from '@/components/data-display/truncated-text';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatInstant } from '@/lib/format';
import type { MemberSummary } from '../member-contract';
import { memberTypeLabel } from '../member-rules';

const SINCE = { started: 'Started', submitted: 'Submitted' };

function day(
  { createdAt, submittedAt }: MemberSummary,
  { since, timeZone }: { since: keyof typeof SINCE; timeZone: string },
): string {
  const instant = since === 'started' ? createdAt : submittedAt;
  return instant === null ? '—' : formatInstant(instant, timeZone).date;
}

/** One page of members. A list of applications leaves out the number and the status, since none has a
 * number and all have one status, and says when each was started or last submitted. */
export function MemberDirectoryTable({
  members,
  applications,
  hrefBase = '/members/',
}: {
  members: readonly MemberSummary[];
  /** For a list of applications: the day shown, in the institution's time zone. */
  applications?: { since: 'started' | 'submitted'; timeZone: string };
  /** What a member's id is added to: their record, unless choosing one opens something else. */
  hrefBase?: string;
}) {
  return (
    // Keyboard-scrollable at 375 px, where the 760 px table overflows, as the other directories.
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label={applications ? 'Applications table' : 'Members table'}
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table
        stickyHeader
        aria-label={applications ? 'Applications' : 'Members'}
        sx={{ minWidth: applications ? 640 : 760 }}
      >
        <TableHead>
          <TableRow>
            <TableCell>Name</TableCell>
            {!applications && <TableCell>Member number</TableCell>}
            <TableCell>Type</TableCell>
            <TableCell>Branch</TableCell>
            <TableCell>{applications ? SINCE[applications.since] : 'Status'}</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {members.map((member) => (
            <TableRow key={member.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`${hrefBase}${member.id}`}
                  variant="body2"
                  noWrap
                  title={member.displayName}
                  sx={{ display: 'block', maxWidth: 320, fontWeight: 700 }}
                >
                  {member.displayName}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              {!applications && (
                <TableCell>
                  {member.memberNumber === null ? (
                    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                      Not issued
                    </Typography>
                  ) : (
                    <Typography variant="body2" sx={{ fontFamily: 'monospace' }}>
                      {member.memberNumber}
                    </Typography>
                  )}
                </TableCell>
              )}
              <TableCell>{memberTypeLabel(member.memberType)}</TableCell>
              <TableCell>
                <TruncatedText value={member.homeBranchName} maxWidth={200} />
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {applications === undefined ? (
                  <StatusChip value={member.status} />
                ) : (
                  day(member, applications)
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
