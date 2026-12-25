import type { ReactNode } from 'react';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { formatBusinessDate } from '@/lib/format';
import type { MemberDocument } from '../documents-contract';
import { documentLabel } from '../documents-rules';

/** A member's documents. A payment reference the reader may not see is said to be withheld where
 * one could be, because the platform answers the same for one that was never recorded. */
export function DocumentsTable({
  documents,
  addedOn,
  seesReferences,
  rowActions,
}: {
  documents: readonly MemberDocument[];
  addedOn: (document: MemberDocument) => string;
  seesReferences: boolean;
  rowActions: (document: MemberDocument) => ReactNode;
}) {
  const reference = ({ type, paymentReference }: MemberDocument) => {
    if (paymentReference !== null) return paymentReference;
    return type === 'PROOF_OF_PAYMENT' && !seesReferences ? 'Not shown to you' : '—';
  };
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Documents table">
      <Table aria-label="Documents" sx={{ minWidth: 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>Document</TableCell>
            <TableCell>Added</TableCell>
            <TableCell>Valid until</TableCell>
            <TableCell>Payment reference</TableCell>
            <TableCell align="right">Actions</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {documents.map((document) => (
            <TableRow key={document.id}>
              <TableCell>{documentLabel(document.type)}</TableCell>
              <TableCell>{addedOn(document)}</TableCell>
              <TableCell>
                {document.expiresOn ? formatBusinessDate(document.expiresOn, 'short') : '—'}
              </TableCell>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>{reference(document)}</TableCell>
              <TableCell align="right">{rowActions(document)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
