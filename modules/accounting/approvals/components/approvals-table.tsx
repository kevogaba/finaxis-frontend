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
import type { ActorRef } from '@/lib/api/wire';
import { formatInstant, shortId } from '@/lib/format';
import type { PendingApproval } from '../approvals-contract';
import { describeApproval } from '../approvals-rules';

interface ApprovalsTableProps {
  approvals: readonly PendingApproval[];
  /** What to do first, by record id: a journal of another branch is approved from that branch. */
  hints: ReadonlyMap<string, string>;
  timeZone: string;
}

/** Whoever submitted it: a member without a name by a short id. */
const submitterLabel = (submitter: ActorRef) =>
  submitter === null
    ? 'Someone outside the institution'
    : (submitter.displayName ?? shortId(submitter.id));

/** What waits for a decision, each row opening the record it is decided on. */
export function ApprovalsTable({ approvals, hints, timeZone }: ApprovalsTableProps) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Approvals table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Waiting for approval" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Record</TableCell>
            <TableCell>Kind</TableCell>
            <TableCell>Submitted by</TableCell>
            <TableCell>Submitted</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {approvals.map((approval) => {
            const { kind, href } = describeApproval(approval);
            const hint = hints.get(approval.recordId);
            const submitted = formatInstant(approval.submittedAt, timeZone);
            return (
              <TableRow key={`${approval.type}-${approval.recordId}`}>
                <TableCell sx={{ overflowWrap: 'anywhere', minWidth: 220 }}>
                  {href === null ? (
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>
                      {approval.label}
                    </Typography>
                  ) : (
                    <Link component={NextLink} href={href} variant="body2" sx={{ fontWeight: 700 }}>
                      {approval.label}
                      <LinkPendingIndicator />
                    </Link>
                  )}
                  {hint !== undefined && (
                    <Typography variant="caption" component="p" sx={{ color: 'text.secondary' }}>
                      {hint}
                    </Typography>
                  )}
                </TableCell>
                <TableCell>{kind}</TableCell>
                <TableCell>{submitterLabel(approval.submittedBy)}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{submitted.date}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
