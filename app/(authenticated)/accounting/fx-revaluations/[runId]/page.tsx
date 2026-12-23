import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import CurrencyExchangeOutlined from '@mui/icons-material/CurrencyExchangeOutlined';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { uuidSchema } from '@/lib/api/wire';
import { formatBusinessDate, formatInstant } from '@/lib/format';
import { personLabel } from '@/modules/accounting/exchange-rates/rate-rules';
import { RevaluationLinesTable } from '@/modules/accounting/fx-revaluations/components/revaluation-lines-table';
import { parseRunLinesQuery } from '@/modules/accounting/fx-revaluations/revaluation-query';
import {
  canReadRevaluations,
  periodRevaluationHref,
  REVALUATIONS_PATH,
} from '@/modules/accounting/fx-revaluations/revaluation-rules';
import { getRevaluationRun } from '@/modules/accounting/fx-revaluations/revaluation-service';
import { journalLineAccountNames } from '@/modules/accounting/journals/account-options';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { canReadPostedJournals } from '@/modules/accounting/posted-journals/posted-rules';

export const metadata: Metadata = { title: 'FX revaluation run' };

const LINES = 'Balances in this run';

interface RevaluationRunPageProps {
  params: Promise<{ runId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One revaluation run: who ran it, what it posted, and a page of the balances it looked at. */
export default async function RevaluationRunPage({
  params,
  searchParams,
}: RevaluationRunPageProps) {
  const { runId } = await params;
  if (!uuidSchema.safeParse(runId).success) notFound();
  const query = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const profile = selected.kind === 'resolved' ? selected.profile : undefined;
  const holder = permissionHolder(profile);
  const plainHeader = (
    <PageHeader eyebrow="Accounting · FX revaluations" title="FX revaluation run" />
  );
  if (profile === undefined || !canReadRevaluations(holder)) {
    return (
      <>
        {plainHeader}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [result, timeZone] = await Promise.all([
    load(getRevaluationRun(runId, parseRunLinesQuery(query))),
    getOrganisationTimeZone(),
  ]);
  if (!result.ok) {
    if (result.problem.code === 'accounting.fx_revaluation_run_not_found') notFound();
    return (
      <>
        {plainHeader}
        <Paper>
          <ErrorState problem={result.problem} />
        </Paper>
      </>
    );
  }

  const { run, lines, page } = result.value;
  const lastPage = lastPageIfPastEnd(page);
  if (lastPage !== null) {
    redirect(
      hrefWith(`${REVALUATIONS_PATH}/${run.id}`, query, {
        page: lastPage === 0 ? null : String(lastPage),
      }),
    );
  }
  const [names, branchNames, { accounts }] = await Promise.all([
    resolveUserNames([run.createdBy]),
    resolveBranchNames(
      lines.flatMap((line) => (line.branchId === null ? [] : [line.branchId])),
      profile,
    ),
    // A run's lines name accounts by id only.
    journalLineAccountNames(
      holder,
      lines.map((line) => line.accountId),
    ),
  ]);
  const date = formatBusinessDate(run.revaluationDate, 'short');
  const when = formatInstant(run.createdAt, timeZone);

  return (
    <>
      <RecordHero
        back={{ href: REVALUATIONS_PATH, label: 'Back to FX revaluations' }}
        avatar={{ kind: 'icon', icon: <CurrencyExchangeOutlined /> }}
        eyebrow="Accounting · FX revaluation"
        title={`FX revaluation for ${date}`}
        subtitle={`Run ${run.runNumber} for this period`}
        actions={
          <HeaderActions
            subject={`FX revaluation for ${date}`}
            secondary={{
              id: 'preview',
              label: 'Preview this period again',
              href: periodRevaluationHref(run.fiscalPeriodId),
            }}
          />
        }
      />
      <PageStack>
        <SectionCard title="Details">
          <DescriptionList
            items={[
              { label: 'Period ending', value: date },
              {
                label: 'Run by',
                value: `${personLabel(run.createdBy, profile.user_id, names)}, ${when.date} at ${when.time}`,
              },
              {
                label: 'Balances adjusted',
                value: `${run.linesAdjusted} of ${run.linesConsidered}`,
              },
              { label: 'Journals posted', value: String(run.journalsPosted) },
            ]}
          />
        </SectionCard>
        <SectionCard title={LINES}>
          {lines.length > 0 ? (
            <RevaluationLinesTable
              caption={LINES}
              lines={lines}
              functionalCurrency={run.functionalCurrencyCode}
              accounts={accounts}
              branchNames={branchNames}
              canOpenAccounts={canTenantWide(holder, 'gl_account.view')}
              showJournals={canReadPostedJournals(holder)}
            />
          ) : (
            <Box sx={{ px: 4, py: 4 }}>This run found no foreign-currency balances.</Box>
          )}
          {page.totalItems > 0 && <TablePaginationBar page={page} />}
        </SectionCard>
      </PageStack>
    </>
  );
}
