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
import { formatBusinessDate } from '@/lib/format';
import { CHART_TEMPLATE_STATUSES, labelFor } from '@/modules/accounting/reference-data';
import type { PackTemplate } from '../reference-data-contract';
import { packPath } from '../reference-data-query';

/** A pack's chart templates, by code and version. The name links to the template's record. */
export function PackTemplatesTable({
  packId,
  templates,
}: {
  packId: string;
  templates: readonly PackTemplate[];
}) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Chart templates table">
      <Table aria-label="Chart templates" sx={{ minWidth: 720 }}>
        <TableHead>
          <TableRow>
            <TableCell>Template</TableCell>
            <TableCell>Code</TableCell>
            <TableCell>Version</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Offered from</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {templates.map((template) => (
            <TableRow key={template.id}>
              <TableCell>
                <Link
                  component={NextLink}
                  href={`${packPath(packId)}/templates/${template.id}`}
                  variant="body2"
                  sx={{ fontWeight: 700 }}
                >
                  {template.name}
                  <LinkPendingIndicator />
                </Link>
              </TableCell>
              <TableCell sx={{ fontFamily: 'monospace' }}>{template.code}</TableCell>
              <TableCell>{template.versionNumber}</TableCell>
              <TableCell>
                <StatusChip
                  value={template.status}
                  label={labelFor(CHART_TEMPLATE_STATUSES, template.status)}
                />
              </TableCell>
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
