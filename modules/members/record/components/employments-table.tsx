import type { ReactNode } from 'react';
import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate } from '@/lib/format';
import { EMPLOYERS_PATH } from '../../employers/employer-rules';
import type { Employment } from '../member-record-contract';

interface EmploymentsTableProps {
  employments: readonly Employment[];
  /** Whether the reader can open an employer's own record. */
  linked: boolean;
  /** What a draft's author can do with one of them; nothing for anyone else. */
  rowActions?: (employment: Employment) => ReactNode;
}

/** Where a member works and has worked, in the platform's order: by first day. */
export function EmploymentsTable({ employments, linked, rowActions }: EmploymentsTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Employment table">
      <Table aria-label="Employment" sx={{ minWidth: rowActions ? 800 : 600 }}>
        <TableHead>
          <TableRow>
            <TableCell>Employer</TableCell>
            <TableCell>Payroll number</TableCell>
            <TableCell>First day</TableCell>
            <TableCell>Last day</TableCell>
            {rowActions && <TableCell align="right">Actions</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {employments.map((employment) => (
            <TableRow key={employment.id}>
              <TableCell sx={{ overflowWrap: 'anywhere' }}>
                {linked ? (
                  <Link component={NextLink} href={`${EMPLOYERS_PATH}/${employment.employerId}`}>
                    {employment.employerName}
                  </Link>
                ) : (
                  employment.employerName
                )}
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  {employment.employerCode}
                </Typography>
              </TableCell>
              <TableCell sx={{ fontFamily: 'monospace', overflowWrap: 'anywhere' }}>
                {employment.payrollNumber ?? '—'}
              </TableCell>
              <TableCell>{formatBusinessDate(employment.fromDate, 'short')}</TableCell>
              <TableCell>
                {employment.toDate ? formatBusinessDate(employment.toDate, 'short') : 'No end date'}
              </TableCell>
              {rowActions && <TableCell align="right">{rowActions(employment)}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
