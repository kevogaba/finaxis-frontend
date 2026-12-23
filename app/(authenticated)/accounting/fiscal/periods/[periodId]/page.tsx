import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate } from '@/lib/format';
import { holdsAccountingCode } from '@/modules/accounting/accounting-permissions';
import { CloseEvidenceCard } from '@/modules/accounting/fiscal/components/close-evidence-card';
import { CloseRequestCard } from '@/modules/accounting/fiscal/components/close-request-card';
import { CloseRequestHistory } from '@/modules/accounting/fiscal/components/close-request-history';
import {
  PeriodActions,
  type PeriodActionView,
} from '@/modules/accounting/fiscal/components/period-actions';
import {
  DEFAULT_CLOSE_REQUEST_PAGE_SIZE,
  parseHistoryQuery,
} from '@/modules/accounting/fiscal/fiscal-query';
import {
  getCloseEvidence,
  getFiscalPeriod,
  getFiscalYear,
  getPendingCloseRequest,
  isFiscalNotFound,
  isPageInvalid,
  listCloseRequests,
  readPeriodCloseSwitch,
} from '@/modules/accounting/fiscal/fiscal-service';
import {
  closesFiscalYear,
  periodActionPermitted,
  periodActionState,
  periodActionVisible,
  requestDecisionPermitted,
  requestDecisionState,
  type PeriodAction,
  type RequestDecision,
} from '@/modules/accounting/fiscal/fiscal-rules';
import {
  canReadRevaluations,
  periodRevaluationHref,
} from '@/modules/accounting/fx-revaluations/revaluation-rules';
import type { SwitchState } from '@/modules/administration/approvals/maker-checker';
import {
  FISCAL_PERIOD_STATUSES,
  labelFor,
  periodStatusTone,
} from '@/modules/accounting/reference-data';
import type { RequestDecisionView } from '@/modules/accounting/fiscal/components/close-request-card';
import { canReadReports } from '@/modules/accounting/reports/report-rules';

export const metadata: Metadata = { title: 'Fiscal period' };

const EYEBROW = 'Accounting · Fiscal period';
const PERIOD_ACTIONS: readonly PeriodAction[] = ['open', 'close', 'requestClose', 'reopen', 'lock'];
const DECISIONS: readonly RequestDecision[] = ['approve', 'reject', 'withdraw'];
const NOTE_ON = "Your organisation closes periods by request and a second person's approval.";

interface PeriodRecordPageProps {
  params: Promise<{ periodId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The history's own URL: the page is 0-based, and the default size is left out. */
function historyHref(periodId: string, page: number, size: number): string {
  const params = new URLSearchParams();
  if (page > 0) params.set('page', String(page));
  if (size !== DEFAULT_CLOSE_REQUEST_PAGE_SIZE) params.set('size', String(size));
  const query = params.toString();
  return `/accounting/fiscal/periods/${periodId}${query ? `?${query}` : ''}`;
}

/**
 * The period record (`/accounting/fiscal/periods/[periodId]`): the hero with the status and the
 * period's actions, then the pending close request, the close evidence and the close-request
 * history. A close action the status or a pending request blocks is shown disabled with its reason.
 */
export default async function FiscalPeriodRecordPage({
  params,
  searchParams,
}: PeriodRecordPageProps) {
  const { periodId } = await params;
  if (!UUID_PATTERN.test(periodId)) notFound();
  const query = parseHistoryQuery(toSearchParams(await searchParams));

  const [selected, timeZone] = await Promise.all([
    getCurrentContextProfile(),
    getOrganisationTimeZone(),
  ]);
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const callerId = resolved?.profile.user_id ?? null;
  const contextOrganisationId = resolved?.context.organization.id;
  const header = <PageHeader eyebrow={EYEBROW} title="Fiscal period" />;

  if (!holdsAccountingCode(holder, 'fiscal_period.view')) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const period = await load(getFiscalPeriod(periodId));
  if (!period.ok) {
    if (isFiscalNotFound(period.problem.code)) notFound();
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={period.problem} />
        </Paper>
      </>
    );
  }
  const record = period.value;

  // The switch is read only when the holder may close at all (R1); else it stays unknown, unread.
  const mayClose = periodActionPermitted(holder, 'close');
  const [year, evidence, pending, history, switchState] = await Promise.all([
    load(getFiscalYear(record.fiscalYearId)),
    load(getCloseEvidence(periodId)),
    load(getPendingCloseRequest(periodId)),
    load(listCloseRequests(periodId, query)),
    mayClose ? readPeriodCloseSwitch(holder) : Promise.resolve<SwitchState>('unknown'),
  ]);

  // A page past the last one redirects to it; an out-of-range page (422) to the first (R7).
  if (!history.ok && isPageInvalid(history.problem.code)) {
    redirect(historyHref(periodId, 0, query.size));
  }
  if (history.ok) {
    const last = lastPageIfPastEnd(history.value.page);
    if (last !== null) redirect(historyHref(periodId, last, query.size));
  }

  if (!pending.ok) {
    return (
      <>
        {header}
        <Paper>
          <ErrorState problem={pending.problem} />
        </Paper>
      </>
    );
  }
  const pendingRequest = pending.value;

  const actions: PeriodActionView[] = PERIOD_ACTIONS.filter((action) =>
    periodActionVisible(holder, action, switchState),
  ).map((action) => ({
    action,
    ...periodActionState(holder, record, action, pendingRequest),
  }));
  const decisions: RequestDecisionView[] =
    pendingRequest !== null && requestDecisionPermitted(holder)
      ? DECISIONS.map((decision) => ({
          decision,
          ...requestDecisionState(holder, pendingRequest, decision, callerId),
        }))
      : [];
  // Unknown when the year read failed: the dialogs then say only what holds for any period.
  const closesYear = year.ok && closesFiscalYear(record, year.value) ? year.value.name : null;
  // R21: the period's trial balance and income statement, for a holder who reads reports.
  const reportLinks = canReadReports(holder) ? (
    <>
      <Button
        component={NextLink}
        href={`/accounting/reports/trial-balance?fiscal_period_id=${record.id}`}
        variant="outlined"
      >
        Trial balance
      </Button>
      <Button
        component={NextLink}
        href={`/accounting/reports/income-statement?fiscal_period_id=${record.id}`}
        variant="outlined"
      >
        Income statement
      </Button>
    </>
  ) : null;
  const revaluationLink = canReadRevaluations(holder) ? (
    <Button component={NextLink} href={periodRevaluationHref(record.id)} variant="outlined">
      FX revaluation
    </Button>
  ) : null;
  const yearLink = year.ok
    ? { href: `/accounting/fiscal/${year.value.id}`, label: `Back to ${year.value.name}` }
    : { href: '/accounting/fiscal', label: 'Back to fiscal calendar' };

  return (
    <>
      <RecordHero
        back={yearLink}
        avatar={{ kind: 'icon', icon: <CalendarMonthOutlined /> }}
        eyebrow={EYEBROW}
        title={record.name}
        subtitle={`Period ${record.number} · ${formatBusinessDate(record.startDate, 'short')} – ${formatBusinessDate(record.endDate, 'short')}`}
        status={
          <StatusChip
            value={record.status}
            label={labelFor(FISCAL_PERIOD_STATUSES, record.status)}
            tone={periodStatusTone(record.status)}
          />
        }
        actions={
          actions.length > 0 || reportLinks !== null || revaluationLink !== null ? (
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center' }}>
              {reportLinks}
              {revaluationLink}
              {actions.length > 0 && (
                <PeriodActions
                  periodId={record.id}
                  periodName={record.name}
                  actions={actions}
                  closesYear={closesYear}
                  contextOrganisationId={contextOrganisationId}
                />
              )}
            </Box>
          ) : undefined
        }
      />
      {switchState === 'on' && (
        <Alert severity="info" sx={{ mb: 3 }}>
          {NOTE_ON}
        </Alert>
      )}
      {closesYear !== null && record.status === 'OPEN' && (
        <Alert severity="info" sx={{ mb: 3 }}>
          {`This is the last period of ${closesYear}, so closing it closes the year. `}
          <Link
            component={NextLink}
            href={`/accounting/fiscal/${record.fiscalYearId}`}
            underline="always"
          >
            See what the year-end close will post
          </Link>
        </Alert>
      )}
      {pendingRequest !== null && (
        <CloseRequestCard
          periodName={record.name}
          request={pendingRequest}
          callerId={callerId}
          timeZone={timeZone}
          closesYear={closesYear}
          decisions={decisions}
          contextOrganisationId={contextOrganisationId}
        />
      )}
      {evidence.ok ? (
        <CloseEvidenceCard evidence={evidence.value} />
      ) : (
        <SectionCard title="Close evidence">
          <ErrorState problem={evidence.problem} />
        </SectionCard>
      )}
      {history.ok ? (
        <CloseRequestHistory
          requests={history.value.items}
          page={history.value.page}
          callerId={callerId}
          timeZone={timeZone}
        />
      ) : (
        <SectionCard title="Close requests">
          <ErrorState problem={history.problem} />
        </SectionCard>
      )}
    </>
  );
}
