import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatInstant } from '@/lib/format';
import { languageName } from '@/modules/administration/regulatory-profile/profile-rules';
import { personLabel } from '../../exchange-rates/rate-rules';
import type { Adoption, ChartTemplate } from '../template-contract';
import { adoptionPath, templateName } from '../template-rules';
import { AdoptionStatusChip } from './adoption-status-chip';

interface AdoptionsTableProps {
  adoptions: readonly Adoption[];
  /** The offered templates, for their names; a request names its template by id only. */
  templates: readonly ChartTemplate[];
  names: ReadonlyMap<string, string>;
  callerId: string;
  timeZone: string;
  caption: string;
}

/** Requests to adopt a template, newest first. */
export function AdoptionsTable({
  adoptions,
  templates,
  names,
  callerId,
  timeZone,
  caption,
}: AdoptionsTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label={`${caption} table`}>
      <Table aria-label={caption} sx={{ minWidth: 640 }}>
        <TableHead>
          <TableRow>
            <TableCell>Template</TableCell>
            <TableCell>Language</TableCell>
            <TableCell>Status</TableCell>
            <TableCell>Requested by</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {adoptions.map((adoption) => {
            const requested = formatInstant(adoption.createdAt, timeZone);
            return (
              <TableRow key={adoption.id}>
                <TableCell>
                  <Link
                    component={NextLink}
                    href={adoptionPath(adoption.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {templateName(adoption.templateId, templates)}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell>{languageName(adoption.languageCode)}</TableCell>
                <TableCell>
                  <AdoptionStatusChip status={adoption.status} />
                </TableCell>
                <TableCell>
                  <Typography variant="body2">
                    {personLabel(adoption.createdBy, callerId, names)}
                  </Typography>
                  <Typography
                    variant="caption"
                    sx={{ display: 'block', color: 'text.secondary', whiteSpace: 'nowrap' }}
                  >
                    {requested.date}, {requested.time}
                  </Typography>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
