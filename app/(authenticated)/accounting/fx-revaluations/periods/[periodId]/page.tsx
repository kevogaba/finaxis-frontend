import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import CurrencyExchangeOutlined from '@mui/icons-material/CurrencyExchangeOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { uuidSchema } from '@/lib/api/wire';
import { formatBusinessDate } from '@/lib/format';
import {
  canProposeRates,
  proposeCorrectionHref,
} from '@/modules/accounting/exchange-rates/rate-rules';
import { getFiscalPeriod } from '@/modules/accounting/fiscal/fiscal-service';
import { RevaluationLinesTable } from '@/modules/accounting/fx-revaluations/components/revaluation-lines-table';
import { RunRevaluation } from '@/modules/accounting/fx-revaluations/components/run-revaluation';
import {
  canReadRevaluations,
  canRunRevaluation,
  openRun,
  periodRunsHref,
  REVALUATIONS_PATH,
  revaluationState,
} from '@/modules/accounting/fx-revaluations/revaluation-rules';
import { getRevaluationPreview } from '@/modules/accounting/fx-revaluations/revaluation-service';
import { journalLineAccountNames } from '@/modules/accounting/journals/account-options';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';

export const metadata: Metadata = { title: 'FX revaluation preview' };

const EYEBROW = 'Accounting · FX revaluations';
const TITLE = 'FX revaluation preview';
const LINES = 'Foreign-currency balances';

interface PeriodRevaluationPageProps {
  params: Promise<{ periodId: string }>;
}

/**
 * What revaluing one period would post, and the run itself. The period's status and the business date
 * are read only where the holder may: without them the platform alone decides whether a run may start.
 */
export default async function PeriodRevaluationPage({ params }: PeriodRevaluationPageProps) {
  const { periodId } = await params;
  if (!uuidSchema.safeParse(periodId).success) notFound();
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const plainHeader = <PageHeader eyebrow={EYEBROW} title={TITLE} />;
  if (resolved === null || !canReadRevaluations(holder)) {
    return (
      <>
        {plainHeader}
        <Paper>
          <ForbiddenState />
        </Paper>
      </>
    );
  }

  const [result, period, businessDate] = await Promise.all([
    load(getRevaluationPreview(periodId)),
    canTenantWide(holder, 'fiscal_period.view') ? load(getFiscalPeriod(periodId)) : null,
    canTenantWide(holder, 'business_date.view') ? load(getBusinessDate()) : null,
  ]);
  if (!result.ok) {
    if (result.problem.code === 'accounting.fiscal_period_not_found') notFound();
    return (
      <>
        {plainHeader}
        <Paper>
          <ErrorState problem={result.problem} />
        </Paper>
      </>
    );
  }

  const preview = result.value;
  const [branchNames, { accounts }] = await Promise.all([
    resolveBranchNames(
      preview.lines.flatMap((line) => (line.branchId === null ? [] : [line.branchId])),
      resolved.profile,
    ),
    journalLineAccountNames(
      holder,
      preview.lines.map((line) => line.accountId),
    ),
  ]);
  const state = revaluationState(preview);
  const date = formatBusinessDate(preview.revaluationDate, 'short');
  const today = businessDate?.ok ? businessDate.value.date : null;
  // ISO dates compare as strings; the last day itself counts as ended.
  const ended =
    today === null ? null : fromWireDate(today) >= fromWireDate(preview.revaluationDate);
  const knownPeriod = period?.ok ? period.value : null;
  const mayPropose = canProposeRates(holder);
  const run = canRunRevaluation(holder)
    ? openRun({ state, periodStatus: knownPeriod?.status ?? null, ended })
    : null;
  const total = preview.linesConsidered;

  return (
    <>
      <RecordHero
        back={{ href: REVALUATIONS_PATH, label: 'Back to FX revaluations' }}
        avatar={{ kind: 'icon', icon: <CurrencyExchangeOutlined /> }}
        eyebrow={EYEBROW}
        title={TITLE}
        subtitle={`${knownPeriod === null ? 'The period' : knownPeriod.name}, revalued at the closing rates for ${date}`}
        actions={
          run?.open ? (
            <RunRevaluation
              periodId={periodId}
              date={date}
              adjusted={preview.linesAdjusted}
              contextOrganisationId={resolved.context.organization.id}
            />
          ) : undefined
        }
        note={run?.note}
      />
      <PageStack>
        {state === 'missingRates' && (
          <Alert severity="warning">
            {`There is no approved closing rate for ${date} for ${preview.missingRateCurrencies.join(', ')}. The period can't be revalued or closed without one. `}
            {mayPropose &&
              preview.missingRateCurrencies.map((currency) => (
                <Box key={currency} component="span" sx={{ mr: 2 }}>
                  <Link
                    component={NextLink}
                    href={proposeCorrectionHref({
                      currencyCode: currency,
                      rateType: 'CLOSING',
                      rateDate: preview.revaluationDate,
                    })}
                    underline="always"
                  >
                    {`Propose a closing rate for ${currency}`}
                  </Link>
                </Box>
              ))}
          </Alert>
        )}
        {state === 'none' && (
          <Alert severity="info">
            {`No foreign-currency balances need revaluing on ${date}. The period can close without a revaluation.`}
          </Alert>
        )}
        {state === 'current' && (
          <Alert severity="success">
            Every balance already matches its closing rate. There is nothing to adjust.
          </Alert>
        )}
        {state === 'due' && (
          <Alert severity="info">
            {`${total === 1 ? '1 balance needs' : `${preview.linesAdjusted} of ${total} balances need`} adjusting. The period can't close until a run posts the difference.`}
          </Alert>
        )}
        <SectionCard
          title={LINES}
          description="These figures come from what is posted now and change until a run."
          actions={
            <Button component={NextLink} href={periodRunsHref(periodId)} size="small">
              Past runs for this period
            </Button>
          }
        >
          {preview.lines.length > 0 ? (
            <RevaluationLinesTable
              caption={LINES}
              lines={preview.lines}
              functionalCurrency={preview.functionalCurrencyCode}
              accounts={accounts}
              branchNames={branchNames}
              canOpenAccounts={canTenantWide(holder, 'gl_account.view')}
            />
          ) : (
            <Box sx={{ px: 4, py: 4 }}>There are no balances to show.</Box>
          )}
        </SectionCard>
      </PageStack>
    </>
  );
}
