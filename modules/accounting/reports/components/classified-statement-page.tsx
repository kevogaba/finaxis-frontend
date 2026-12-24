import type { ReactNode } from 'react';
import 'server-only';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import NextLink from '@/components/navigation/next-link';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import {
  ListToolbar,
  type ToolbarChip,
  type ToolbarField,
} from '@/components/data-display/list-toolbar';
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import { canTenantWide } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { accountingWorkspace } from '../../accounting-module';
import { getFiscalPeriod } from '../../fiscal/fiscal-service';
import { templateLanguages } from '../../chart-templates/template-service';
import {
  canReadClassifications,
  UNCLASSIFIED_PATH,
} from '../../classification/classification-rules';
import { completeWindow, windowProblem } from '../../posted-journals/posted-query';
import { ReportNotes } from './report-notes';
import { ReportScopeLine } from './report-scope-line';
import { COMPARATIVE, spanLabel } from '../report-comparison';
import { loadReportContext } from '../report-context';
import { parsePeriodicReportQuery } from '../report-query';
import {
  isUnclassifiedRefusal,
  reportNotes,
  reportProblem,
  resolveReportBranch,
  windowProblemMessage,
} from '../report-rules';
import type { ClassifiedStatementOptions, ReportScope } from '../report-service';
import { languageName } from '@/modules/administration/regulatory-profile/profile-rules';
import { canonicalReportUrl, reportHref } from '../report-url';

const FORBIDDEN_DESCRIPTION = 'Reports need the report view permission.';
const LANGUAGE = 'language';
const COMPARE_FIELD: ToolbarField = {
  kind: 'select',
  name: COMPARATIVE,
  label: 'Compare with',
  allLabel: 'Nothing',
  options: [{ value: 'true', label: 'A year earlier' }],
};

/** The span the statement covers: a fiscal period, or an ISO window already completed (R4). */
type Span =
  { kind: 'period'; fiscalPeriodId: string } | { kind: 'window'; from: string; to: string };

interface ClassifiedStatementPage<T extends { fromDate: string; toDate: string }> {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  title: string;
  description: string;
  path: string;
  /** The scheme its lines belong to, which the unclassified accounts are listed by. */
  scheme: 'CASH_FLOW' | 'EQUITY_COMPONENT';
  read: (
    scope: ReportScope,
    branchId: string | null,
    options: ClassifiedStatementOptions,
  ) => Promise<T>;
  view: (statement: T) => ReactNode;
}

/**
 * The page of a statement read through the pack's reporting lines: the cash flow or the changes in
 * equity, over a fiscal period or a date window, on the income statement's rules (R3-R6, R14, R20).
 * The language is offered only when the pack's languages can be read and there is a choice; otherwise
 * the platform uses the pack's default. An async function called by both pages, not a component.
 */
export async function classifiedStatementPage<T extends { fromDate: string; toDate: string }>({
  searchParams,
  title,
  description,
  path,
  scheme,
  read: readStatement,
  view,
}: ClassifiedStatementPage<T>) {
  const params = toSearchParams(await searchParams);
  const requested = parsePeriodicReportQuery(params);
  const comparative = params.get(COMPARATIVE) === 'true';
  const context = await loadReportContext();
  const header = (
    <PageHeader eyebrow={accountingWorkspace.name} title={title} description={description} />
  );

  if (context.kind === 'forbidden') {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState description={FORBIDDEN_DESCRIPTION} />
        </Paper>
      </>
    );
  }

  const languages = await templateLanguages(context.holder);
  const asked = params.get(LANGUAGE);
  // The default is left out of the URL, as every toolbar default is.
  const languageCode =
    languages.complete && asked !== languages.defaultCode && languages.codes.includes(asked ?? '')
      ? asked
      : null;
  const compared = { [COMPARATIVE]: comparative ? 'true' : null, [LANGUAGE]: languageCode };

  const span: Span =
    requested.scope.kind === 'period'
      ? { kind: 'period', fiscalPeriodId: requested.scope.fiscalPeriodId }
      : {
          kind: 'window',
          ...completeWindow(requested.scope.from, requested.scope.to, context.reference),
        };
  const { branchId, dropped } = resolveReportBranch(
    requested.branchId,
    context.scope,
    context.branchOptions,
    context.selectedBranchId,
  );
  // A tenant-wide reader's unknown branch stays in the URL, so its note shows (as on journals).
  const branchWanted = dropped ? requested.branchId : branchId;
  const target = canonicalReportUrl(
    path,
    params,
    span.kind === 'period'
      ? {
          fiscal_period_id: span.fiscalPeriodId,
          from: null,
          to: null,
          branch_id: branchWanted,
          ...compared,
        }
      : {
          fiscal_period_id: null,
          from: span.from,
          to: span.to,
          branch_id: branchWanted,
          ...compared,
        },
  );
  if (target !== null) redirect(target);

  const branchName = context.branchOptions.find((option) => option.value === branchId)?.label;
  const branchLabel = branchId === null ? 'All branches' : (branchName ?? 'this branch');
  const notes = reportNotes({
    scope: context.scope,
    branchId,
    branchName: branchName ?? null,
    dropped,
  });
  const branchField: ToolbarField = {
    kind: 'select',
    name: 'branch_id',
    label: 'Branch',
    options: context.branchOptions,
    // A scoped reader has no "all" choice: only its own branches are listed (R3).
    ...(context.scope.tenantWide ? { allLabel: 'All branches' } : {}),
  };
  const choiceFields: ToolbarField[] = [
    branchField,
    COMPARE_FIELD,
    ...(languages.complete && languages.codes.length > 1
      ? [
          {
            kind: 'select' as const,
            name: LANGUAGE,
            label: 'Language',
            allLabel: languageName(languages.defaultCode),
            options: languages.codes
              .filter((code) => code !== languages.defaultCode)
              .map((code) => ({ value: code, label: languageName(code) })),
          },
        ]
      : []),
  ];
  const windowFields: ToolbarField[] = [
    { kind: 'date', name: 'from', label: 'From', clears: ['fiscal_period_id'] },
    { kind: 'date', name: 'to', label: 'To', clears: ['fiscal_period_id'] },
    ...choiceFields,
  ];

  const frame = (
    fields: ToolbarField[],
    chips: ToolbarChip[],
    resultLabel: string,
    body: ReactNode,
  ) => (
    <>
      {header}
      <ListNavigationProvider>
        <PageStack>
          <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
            <ListToolbar
              timeZone={context.timeZone}
              resultLabel={resultLabel}
              fields={fields}
              chips={chips}
            />
            <ListNavigationProgress />
          </Paper>
          <ListBusyRegion>
            <PageStack>
              <ReportNotes notes={notes} />
              {body}
            </PageStack>
          </ListBusyRegion>
        </PageStack>
      </ListNavigationProvider>
    </>
  );

  // Window problems are named and never sent (R6); the toolbar stays usable to fix them.
  if (span.kind === 'window') {
    const problem = windowProblem(span.from, span.to);
    if (problem !== null) {
      return frame(
        windowFields,
        [],
        'No report run',
        <Alert severity="warning">{windowProblemMessage(problem, false)}</Alert>,
      );
    }
  }

  const reportScope: ReportScope =
    span.kind === 'period'
      ? { fiscalPeriodId: span.fiscalPeriodId }
      : { from: span.from, to: span.to };
  const [read, periodRead] = await Promise.all([
    load(readStatement(reportScope, branchId, { comparative, languageCode })),
    span.kind === 'period' && canTenantWide(context.holder, 'fiscal_period.view')
      ? load(getFiscalPeriod(span.fiscalPeriodId))
      : Promise.resolve(null),
  ]);
  const knownPeriod = periodRead?.ok ? periodRead.value : null;
  const knownPeriodName = knownPeriod?.name ?? null;
  const periodName = knownPeriodName ?? 'the chosen period';
  const periodChips: ToolbarChip[] =
    span.kind === 'period'
      ? [{ label: `Fiscal period: ${periodName}`, removeParam: 'fiscal_period_id' }]
      : [];

  if (!read.ok) {
    const problem = reportProblem(read.problem.code, { periodScoped: span.kind === 'period' });
    if (problem === null) {
      return (
        <>
          {header}
          <Paper>
            <ErrorState problem={read.problem} />
          </Paper>
        </>
      );
    }
    if (problem.kind === 'forbidden') {
      return (
        <>
          {header}
          <Paper>
            <ForbiddenState description={problem.message} />
          </Paper>
        </>
      );
    }
    return frame(
      span.kind === 'period' ? choiceFields : windowFields,
      periodChips,
      'No report run',
      <>
        <Alert severity="warning">{problem.message}</Alert>
        {isUnclassifiedRefusal(read.problem.code) && canReadClassifications(context.holder) && (
          <Link
            component={NextLink}
            href={`${UNCLASSIFIED_PATH}?scheme=${scheme}`}
            underline="hover"
          >
            See the accounts
          </Link>
        )}
        {span.kind === 'period' && knownPeriod !== null && (
          <Link
            component={NextLink}
            href={reportHref(path, {
              from: fromWireDate(knownPeriod.startDate),
              to: fromWireDate(knownPeriod.endDate),
              branch_id: branchId,
              ...compared,
            })}
            underline="hover"
          >
            Use dates instead
          </Link>
        )}
      </>,
    );
  }

  const statement = read.value;
  const fromISO = fromWireDate(statement.fromDate);
  const toISO = fromWireDate(statement.toDate);
  const resultLabel = spanLabel(statement.fromDate, statement.toDate);

  if (span.kind === 'period') {
    return frame(
      choiceFields,
      periodChips,
      resultLabel,
      <>
        <ReportScopeLine
          fromDate={statement.fromDate}
          toDate={statement.toDate}
          periodName={knownPeriodName}
          branchLabel={branchLabel}
        />
        <Link
          component={NextLink}
          href={reportHref(path, { from: fromISO, to: toISO, branch_id: branchId, ...compared })}
          underline="hover"
        >
          Use dates instead
        </Link>
        {view(statement)}
      </>,
    );
  }

  return frame(
    windowFields,
    [],
    resultLabel,
    <>
      <ReportScopeLine
        fromDate={statement.fromDate}
        toDate={statement.toDate}
        periodName={null}
        branchLabel={branchLabel}
      />
      {view(statement)}
    </>,
  );
}
