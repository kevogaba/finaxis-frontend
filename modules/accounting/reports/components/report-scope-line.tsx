import Typography from '@mui/material/Typography';
import { formatBusinessDate } from '@/lib/format';

interface ReportScopeLineProps {
  /** Wire dates (`dd-MM-yyyy`) of the span the report covers. */
  fromDate: string;
  toDate: string;
  /** The fiscal period's name in period mode, `null` for a window. */
  periodName: string | null;
  branchLabel: string;
}

/** The sentence under a report's toolbar: the period (if any), the dates and the branch (R10). */
export function ReportScopeLine({
  fromDate,
  toDate,
  periodName,
  branchLabel,
}: ReportScopeLineProps) {
  const period = periodName === null ? '' : `Fiscal period ${periodName} · `;
  const span = `${formatBusinessDate(fromDate, 'short')} to ${formatBusinessDate(toDate, 'short')}`;
  return (
    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
      {`${period}${span} · ${branchLabel}`}
    </Typography>
  );
}
