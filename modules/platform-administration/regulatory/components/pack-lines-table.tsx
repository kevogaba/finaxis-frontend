import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { formatBusinessDate } from '@/lib/format';
import { languagesOf, nameHeading } from '@/modules/accounting/chart-templates/template-rules';
import {
  CASH_FLOW_SECTIONS,
  CLASSIFICATION_SCHEMES,
  labelFor,
} from '@/modules/accounting/reference-data';
import { OPEN_ENDED } from '@/modules/administration/regulatory-profile/profile-rules';
import type { PackReportingLine } from '../reference-data-contract';

/** A pack's reporting lines, named in every language they carry. */
export function PackLinesTable({ lines }: { lines: readonly PackReportingLine[] }) {
  const languages = languagesOf(lines.map((line) => line.labels));
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Reporting lines table">
      <Table aria-label="Reporting lines" sx={{ minWidth: 960 }}>
        <TableHead>
          <TableRow>
            <TableCell>Code</TableCell>
            {languages.map((code) => (
              <TableCell key={code}>{nameHeading(code, languages)}</TableCell>
            ))}
            <TableCell>Statement</TableCell>
            <TableCell>Section</TableCell>
            <TableCell>In force from</TableCell>
            <TableCell>In force to</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {lines.map((line) => (
            <TableRow key={line.id}>
              <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
                {line.lineCode}
              </TableCell>
              {languages.map((code) => (
                <TableCell key={code}>{line.labels[code] ?? '—'}</TableCell>
              ))}
              <TableCell>
                {labelFor(CLASSIFICATION_SCHEMES, line.scheme)}
                {/* Only a regulatory return has a form of its own. */}
                {line.scheme === 'RETURN_LINE' && `, ${line.statementCode}`}
              </TableCell>
              <TableCell>
                {line.section === null ? '—' : labelFor(CASH_FLOW_SECTIONS, line.section)}
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatBusinessDate(line.effectiveFrom, 'short')}
              </TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {line.effectiveTo === null
                  ? OPEN_ENDED
                  : formatBusinessDate(line.effectiveTo, 'short')}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
