import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import CalendarMonthOutlined from '@mui/icons-material/CalendarMonthOutlined';
import Alert from '@mui/material/Alert';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import type { HeaderAction } from '@/components/data-display/header-actions';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate } from '@/lib/format';
import { holdsAccountingCode } from '@/modules/accounting/accounting-permissions';
import { CloseEvidenceCard } from '@/modules/accounting/fiscal/components/close-evidence-card';
import { CloseRequestCard } from '@/modules/accounting/fiscal/components/close-request-card';
import { CloseRequestHistory } from '@/modules/accounting/fiscal/components/close-request-history';
import { PeriodActions } from '@/modules/accounting/fiscal/components/period-actions';
import {
  DEFAULT_CLOSE_REQUEST_PAGE_SIZE,
  parseHistoryQuery,
} from '@/modules/accounting/fiscal/fiscal-query';
import {
  getCloseEvidence,
  getCloseReadiness,
  getFiscalPeriod,
  getFiscalYear,
  getPendingCloseRequest,
  isFiscalNotFound,
  isPageInvalid,
  listCloseRequests,
  readPeriodCloseSwitch,
} from '@/modules/accounting/fiscal/fiscal-service';
import {
  availablePeriodActions,
  availableRequestDecisions,
  closerNote,
  closesFiscalYear,
  periodActionPermitted,
  REQUESTER_WAITS,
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
import { canReadReports } from '@/modules/accounting/reports/report-rules';

export const metadata: Metadata = { title: 'Fiscal period' };

const EYEBROW = 'Accounting · Fiscal period';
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
 * actions open now, then the pending close request, the close evidence and the close-request
 * history.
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
  const names = await resolveUserNames(
    [pendingRequest, ...(history.ok ? history.value.items : [])]
      .flatMap((request) => [request?.requestedBy, request?.decidedBy])
      .filter((id) => typeof id === 'string'),
  );

  const actions = availablePeriodActions(holder, record, pendingRequest, switchState, callerId);
  const decisions = availableRequestDecisions(holder, pendingRequest, callerId);
  // Read only for someone the dialogs will show it to. When it fails they say so, and still work.
  const mayAct =
    decisions.includes('approve') ||
    actions.some((action) => action === 'close' || action === 'requestClose');
  const readiness = mayAct
    ? await load(getCloseReadiness(periodId, pendingRequest?.closeBeforePeriodEnd ?? false))
    : null;
  // Unknown when the year read failed: the dialogs then say only what holds for any period.
  const closesYear = year.ok && closesFiscalYear(record, year.value) ? year.value.name : null;
  // R21: the reports a period can be read over, for a holder who reads reports.
  const links: HeaderAction[] = [
    ...(canReadReports(holder)
      ? [
          {
            id: 'trial-balance',
            label: 'Trial balance',
            href: `/accounting/reports/trial-balance?fiscal_period_id=${record.id}`,
          },
          {
            id: 'income-statement',
            label: 'Income statement',
            href: `/accounting/reports/income-statement?fiscal_period_id=${record.id}`,
          },
          {
            id: 'cash-flow',
            label: 'Cash flow statement',
            href: `/accounting/reports/cash-flow?fiscal_period_id=${record.id}`,
          },
          {
            id: 'changes-in-equity',
            label: 'Changes in equity',
            href: `/accounting/reports/changes-in-equity?fiscal_period_id=${record.id}`,
          },
        ]
      : []),
    ...(canReadRevaluations(holder)
      ? [{ id: 'fx-revaluation', label: 'FX revaluation', href: periodRevaluationHref(record.id) }]
      : []),
  ];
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
          <PeriodActions
            periodId={record.id}
            periodName={record.name}
            actions={actions}
            request={pendingRequest === null ? null : { id: pendingRequest.id, decisions }}
            links={links}
            closesYear={closesYear}
            closeProblems={readiness === null ? [] : readiness.ok ? readiness.value : null}
            contextOrganisationId={contextOrganisationId}
          />
        }
        note={
          decisions.includes('withdraw') ? REQUESTER_WAITS : closerNote(holder, record, callerId)
        }
      />
      <PageStack>
        {switchState === 'on' && <Alert severity="info">{NOTE_ON}</Alert>}
        {closesYear !== null && record.status === 'OPEN' && (
          <Alert severity="info">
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
            request={pendingRequest}
            callerId={callerId}
            timeZone={timeZone}
            names={names}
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
            names={names}
          />
        ) : (
          <SectionCard title="Close requests">
            <ErrorState problem={history.problem} />
          </SectionCard>
        )}
      </PageStack>
    </>
  );
}
