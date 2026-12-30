import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import NextLink from '@/components/navigation/next-link';
import { formatCash } from '../../tills/till-rules';
import type { ReceiptDetails } from '../receipt-contract';

const NUMERIC = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const;

/** What a receipt paid, with its total. */
export function ReceiptPartsTable({
  parts,
  total,
  currencyCode,
  branchLabel,
  opensJournals,
}: {
  parts: readonly (ReceiptDetails['parts'][number] & { name: string })[];
  total: string;
  currencyCode: string;
  branchLabel: (branchId: string) => string;
  opensJournals: boolean;
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="What it paid table">
      <Table aria-label="What it paid" sx={{ minWidth: 560 }}>
        <TableHead>
          <TableRow>
            <TableCell>Paid</TableCell>
            <TableCell>Branch</TableCell>
            {opensJournals && <TableCell>Journal</TableCell>}
            <TableCell sx={NUMERIC}>Amount</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {parts.map((part) => (
            <TableRow key={part.id}>
              <TableCell component="th" scope="row">
                {part.name}
              </TableCell>
              <TableCell>{branchLabel(part.branchId)}</TableCell>
              {opensJournals && (
                <TableCell>
                  <Link
                    component={NextLink}
                    href={`/accounting/journals/${part.journalId}`}
                    aria-label={`Open the journal of ${part.name}`}
                    variant="body2"
                  >
                    Open
                  </Link>
                </TableCell>
              )}
              <TableCell sx={NUMERIC}>{formatCash(part.amount, currencyCode)}</TableCell>
            </TableRow>
          ))}
          <TableRow>
            <TableCell
              component="th"
              scope="row"
              colSpan={opensJournals ? 3 : 2}
              sx={{ fontWeight: 700 }}
            >
              Total
            </TableCell>
            <TableCell sx={{ ...NUMERIC, fontWeight: 700 }}>
              {formatCash(total, currencyCode)}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </TableContainer>
  );
}
