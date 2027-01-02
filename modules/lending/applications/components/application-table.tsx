import Link from '@mui/material/Link';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { StatusChip } from '@/components/data-display/status-chip';
import { LinkPendingIndicator } from '@/components/navigation/link-pending-indicator';
import NextLink from '@/components/navigation/next-link';
import { formatBusinessDate, shortId } from '@/lib/format';
import { NUMERIC, Under } from '../../loans/components/loan-table';
import { KIND_LABELS } from '../../loans/loan-rules';
import { formatMoney } from '../../products/loan-product-rules';
import type { Application, ReviewStage } from '../application-contract';
import {
  applicationChip,
  applicationPath,
  decideByText,
  REVIEW_STAGE_LABELS,
} from '../application-rules';

export function ApplicationChip({
  application,
}: {
  application: Pick<Application, 'status' | 'kind'>;
}) {
  return <StatusChip value={application.status} {...applicationChip(application)} />;
}

interface ApplicationTableProps {
  applications: readonly Application[];
  members: ReadonlyMap<string, { displayName: string }>;
  /** Where those in review are now, by id. */
  stages: ReadonlyMap<string, ReviewStage>;
  /** ISO. */
  today: string | null;
}

/** One page of applications. Server Component. */
export function ApplicationTable({ applications, members, stages, today }: ApplicationTableProps) {
  return (
    <TableContainer tabIndex={0} role="region" aria-label="Applications table">
      <Table aria-label="Applications" sx={{ minWidth: 860 }}>
        <TableHead>
          <TableRow>
            <TableCell>Application</TableCell>
            <TableCell>Member</TableCell>
            <TableCell>Loan</TableCell>
            <TableCell sx={NUMERIC}>Asked for</TableCell>
            <TableCell>Where it is</TableCell>
            <TableCell>Decide by</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {applications.map((application) => {
            const stage = stages.get(application.id);
            const near = decideByText(application, today);
            return (
              <TableRow key={application.id}>
                <TableCell component="th" scope="row">
                  <Link
                    component={NextLink}
                    href={applicationPath(application.id)}
                    variant="body2"
                    sx={{ fontWeight: 700 }}
                  >
                    {String(application.number)}
                    <LinkPendingIndicator />
                  </Link>
                </TableCell>
                <TableCell>
                  {members.get(application.memberId)?.displayName ??
                    `Member ${shortId(application.memberId)}`}
                </TableCell>
                <TableCell>
                  {application.productName}
                  {application.kind !== 'NEW' && <Under>{KIND_LABELS[application.kind]}</Under>}
                </TableCell>
                <TableCell sx={NUMERIC}>
                  {formatMoney(application.amount, application.currencyCode)}
                  <Under>{`${application.instalments} payments`}</Under>
                </TableCell>
                <TableCell>
                  <ApplicationChip application={application} />
                  {stage && <Under>{REVIEW_STAGE_LABELS[stage]}</Under>}
                </TableCell>
                <TableCell>
                  {application.decideBy === null
                    ? '—'
                    : formatBusinessDate(application.decideBy, 'short')}
                  {near && (
                    <Typography
                      variant="body2"
                      sx={{ color: near.late ? 'error.main' : 'text.secondary' }}
                    >
                      {near.text}
                    </Typography>
                  )}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
}
