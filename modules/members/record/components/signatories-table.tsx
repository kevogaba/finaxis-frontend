import type { ReactNode } from 'react';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { memberTypeLabel } from '../../register/member-rules';
import type { Mandate, Signatory } from '../signatories-contract';
import { mandateLabel, signatoryName } from '../signatories-rules';

const memberLink = (memberId: string, name: string) => (
  <Link component={NextLink} href={`/members/${memberId}`}>
    {name}
  </Link>
);

/** Who signs for a member. The platform orders them by id, which means nothing to a reader, so they
 * are shown by name, with those the reader can't be shown last. */
export function SignatoriesTable({
  signatories,
  rowActions,
}: {
  signatories: readonly Signatory[];
  /** What a draft's author can do with one of them; nothing for anyone else. */
  rowActions?: (signatory: Signatory) => ReactNode;
}) {
  const byName = signatories.toSorted(
    (a, b) =>
      Number(a.displayName === null) - Number(b.displayName === null) ||
      (a.displayName ?? '').localeCompare(b.displayName ?? ''),
  );
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Signatories table">
      <Table aria-label="Signatories" sx={{ minWidth: rowActions ? 860 : 660 }}>
        <TableHead>
          <TableRow>
            <TableCell>Name</TableCell>
            <TableCell>Member number</TableCell>
            <TableCell>Role</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Can sign</TableCell>
            {rowActions && <TableCell align="right">Actions</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {byName.map((signatory) => (
            <TableRow key={signatory.memberId}>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>
                {signatory.displayName === null
                  ? signatoryName(signatory)
                  : memberLink(signatory.memberId, signatory.displayName)}
              </TableCell>
              <TableCell sx={{ fontFamily: 'monospace' }}>
                {signatory.memberNumber ?? '—'}
              </TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>{signatory.role}</TableCell>
              <TableCell>
                <StatusChip value={signatory.status} />
              </TableCell>
              <TableCell>{signatory.counts ? 'Yes' : 'Not now'}</TableCell>
              {rowActions && <TableCell align="right">{rowActions(signatory)}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}

/** The members one person signs for, in the platform's order: by name. */
export function MandatesTable({ mandates }: { mandates: readonly Mandate[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Signs for table">
      <Table aria-label="Signs for" sx={{ minWidth: 760 }}>
        <TableHead>
          <TableRow>
            <TableCell>Name</TableCell>
            <TableCell>Member number</TableCell>
            <TableCell>Type</TableCell>
            <TableCell>Role</TableCell>
            <TableCell>Who has to sign</TableCell>
            <TableCell>Status</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {mandates.map((mandate) => (
            <TableRow key={mandate.memberId}>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>
                {memberLink(mandate.memberId, mandate.displayName)}
              </TableCell>
              <TableCell sx={{ fontFamily: 'monospace' }}>{mandate.memberNumber ?? '—'}</TableCell>
              <TableCell>{memberTypeLabel(mandate.memberType)}</TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>{mandate.role}</TableCell>
              <TableCell>{mandateLabel(mandate.mandateRule)}</TableCell>
              <TableCell>
                <StatusChip value={mandate.status} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
