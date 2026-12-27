import type { ReactNode } from 'react';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { formatBusinessDate } from '@/lib/format';
import type { MemberDocument } from '../documents-contract';
import { documentLabel, fileSummary } from '../documents-rules';

function Beneath({ text, children }: { text: string | null; children: ReactNode }) {
  return (
    <>
      {children}
      {text !== null && (
        <Typography
          component="span"
          variant="body2"
          sx={{ display: 'block', color: 'text.secondary' }}
        >
          {text}
        </Typography>
      )}
    </>
  );
}

/** A member's documents. A payment reference the reader may not see is said to be withheld. */
export function DocumentsTable({
  documents,
  addedOn,
  addedBy,
  rowActions,
}: {
  documents: readonly MemberDocument[];
  addedOn: (document: MemberDocument) => string;
  /** Who added it, where the platform says. */
  addedBy: (document: MemberDocument) => string | null;
  rowActions: (document: MemberDocument) => ReactNode;
}) {
  const reference = ({ paymentReference, referenceWithheld }: MemberDocument) =>
    paymentReference ?? (referenceWithheld ? 'Not shown to you' : '—');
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
              <TableCell>
                <Beneath text={fileSummary(document)}>{documentLabel(document.type)}</Beneath>
              </TableCell>
              <TableCell>
                <Beneath text={addedBy(document)}>{addedOn(document)}</Beneath>
              </TableCell>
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
