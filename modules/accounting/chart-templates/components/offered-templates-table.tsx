import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate } from '@/lib/format';
import type { ChartTemplate } from '../template-contract';
import { templatePath } from '../template-rules';

/** The templates the pack offers today. The region scrolls sideways at 375 px. */
export function OfferedTemplatesTable({ templates }: { templates: readonly ChartTemplate[] }) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Templates on offer table">
      <Table aria-label="Templates on offer" sx={{ minWidth: 640 }}>
        <TableHead>
          <TableRow>
            <TableCell>Template</TableCell>
            <TableCell>Code</TableCell>
            <TableCell>Version</TableCell>
            <TableCell>Offered from</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {templates.map((template) => (
            <TableRow key={template.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={templatePath(template.id)}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  {template.name}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell sx={{ fontFamily: 'monospace' }}>{template.code}</TableCell>
              <TableCell>{template.versionNumber}</TableCell>
              <TableCell sx={{ whiteSpace: 'nowrap' }}>
                {formatBusinessDate(template.effectiveFrom, 'short')}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
