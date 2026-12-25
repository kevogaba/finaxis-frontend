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
import type { Employer } from '../employer-contract';
import { EMPLOYERS_PATH, PROPOSAL_LABELS, waitingProposal } from '../employer-rules';

/** The employers by code, the platform's one order. The status is the approved one: what a second
 * person still has to decide has its own column. */
export function EmployerTable({ employers }: { employers: readonly Employer[] }) {
  return (
    <TableContainer
      tabIndex={0}
      role="region"
      aria-label="Employers table"
      sx={{ maxHeight: { md: 'calc(100dvh - 300px)' }, minHeight: 240 }}
    >
      <Table stickyHeader aria-label="Employers" sx={{ minWidth: 820 }}>
        <TableHead>
          <TableRow>
            <TableCell>Name</TableCell>
            <TableCell>Code</TableCell>
            <TableCell>Check-off code</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Waiting for approval</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {employers.map((employer) => {
            const proposal = waitingProposal(employer);
            return (
              <TableRow key={employer.id}>
                <TableCell>
                  <Link
                    component={NextLink}
                    href={`${EMPLOYERS_PATH}/${employer.id}`}
                    variant="body2"
                    noWrap
                    title={employer.name}
                    sx={{ display: 'block', maxWidth: 320, fontWeight: 700 }}
                  >
                    {employer.name}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell sx={{ fontFamily: 'monospace' }}>{employer.code}</TableCell>
                <TableCell
                  sx={
                    employer.checkOffCode === null
                      ? { color: 'text.secondary' }
                      : { fontFamily: 'monospace' }
                  }
                >
                  {employer.checkOffCode ?? 'None'}
                </TableCell>
                <TableCell>
                  <StatusChip value={employer.status} />
                </TableCell>
                <TableCell sx={proposal === null ? { color: 'text.secondary' } : undefined}>
                  {proposal === null ? '—' : PROPOSAL_LABELS[proposal]}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
