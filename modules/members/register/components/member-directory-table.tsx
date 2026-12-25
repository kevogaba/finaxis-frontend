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
import type { MemberSummary } from '../member-contract';
import { memberTypeLabel } from '../member-rules';

export interface MemberRow {
  member: MemberSummary;
  /** The home branch's name, or its short id: the platform sends only the id (MG-10). */
  branch: string;
}

/** The register, by name, which is the platform's one order: no column sorts (MG-5). A list of
 * applications leaves out the number and the status: none has a number, and all have one status. */
export function MemberDirectoryTable({
  rows,
  applications = false,
}: {
  rows: readonly MemberRow[];
  applications?: boolean;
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
        sx={{ minWidth: applications ? 560 : 760 }}
      >
        <TableHead>
          <TableRow>
            <TableCell>Name</TableCell>
            {!applications && <TableCell>Member number</TableCell>}
            <TableCell>Type</TableCell>
            <TableCell>Branch</TableCell>
            {!applications && <TableCell>Status</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map(({ member, branch }) => (
            <TableRow key={member.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`/members/${member.id}`}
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
                <TruncatedText value={branch} maxWidth={200} />
              </TableCell>
              {!applications && (
                <TableCell>
                  <StatusChip value={member.status} />
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
