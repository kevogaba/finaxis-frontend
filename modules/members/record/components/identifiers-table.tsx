import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { formatBusinessDate } from '@/lib/format';
import type { MemberIdentifier } from '../member-record-contract';
import NextLink from '@/components/navigation/next-link';
import { IdentityCheck } from '../../verification/components/identity-check';
import { needsCheck, proofOf } from '../../verification/verification-rules';
import { checkLabel, identifierTypeLabel } from '../member-record-rules';

interface IdentifiersTableProps {
  identifiers: readonly MemberIdentifier[];
  /** Where a number's checks are listed: this page's own address. Left out where none can be. */
  checksUnder?: string;
  /** Given to a second person on a submitted application, who checks each number. */
  check?: { memberId: string; rowVersion: number; contextOrganisationId?: string };
  rowActions?: (identifier: MemberIdentifier) => ReactNode;
}

/** A member's current identifiers, one of each type at most, each value as the platform sent it. */
export function IdentifiersTable({
  identifiers,
  checksUnder,
  check,
  rowActions,
}: IdentifiersTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Identity and contacts table">
      <Table aria-label="Identity and contacts" sx={{ minWidth: rowActions ? 760 : 560 }}>
        <TableHead>
          <TableRow>
            <TableCell>Type</TableCell>
            <TableCell>Number or contact</TableCell>
            <TableCell>Checked</TableCell>
            <TableCell>Expires</TableCell>
            {checksUnder && <TableCell align="right">Checks</TableCell>}
            {rowActions && <TableCell align="right">Actions</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {identifiers.map((identifier) => {
            const { id, type, value, verificationStatus, expiresOn } = identifier;
            return (
              <TableRow key={id}>
                <TableCell>{identifierTypeLabel(type)}</TableCell>
                <TableCell>
                  <Typography
                    variant="body2"
                    sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere' }}
                  >
                    {value}
                  </Typography>
                </TableCell>
                <TableCell>{checkLabel(type, verificationStatus) ?? 'Not applicable'}</TableCell>
                <TableCell>{expiresOn ? formatBusinessDate(expiresOn, 'short') : '—'}</TableCell>
                {checksUnder && (
                  <TableCell align="right">
                    {proofOf(type) !== null && (
                      <Box sx={{ display: 'flex', gap: 2, justifyContent: 'flex-end' }}>
                        {check && needsCheck({ type, verificationStatus }) && (
                          <IdentityCheck {...check} identifier={{ id, type }} />
                        )}
                        <Button
                          size="small"
                          component={NextLink}
                          href={`${checksUnder}/${id}`}
                          aria-label={`See checks of ${identifierTypeLabel(type)}`}
                        >
                          See checks
                        </Button>
                      </Box>
                    )}
                  </TableCell>
                )}
                {rowActions && <TableCell align="right">{rowActions(identifier)}</TableCell>}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
