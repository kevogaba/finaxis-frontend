import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { formatBusinessDate } from '@/lib/format';
import type { MemberIdentifier } from '../member-record-contract';
import { checkLabel, identifierTypeLabel } from '../member-record-rules';

/** A member's current identifiers, one of each type at most, each value as the platform sent it. */
export function IdentifiersTable({ identifiers }: { identifiers: readonly MemberIdentifier[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Identity and contacts table">
      <Table aria-label="Identity and contacts" sx={{ minWidth: 560 }}>
        <TableHead>
          <TableRow>
            <TableCell>Type</TableCell>
            <TableCell>Number or contact</TableCell>
            <TableCell>Checked</TableCell>
            <TableCell>Expires</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {identifiers.map(({ id, type, value, verificationStatus, expiresOn }) => (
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
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
