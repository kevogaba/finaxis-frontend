import type { Metadata } from 'next';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PAGE_GAP, PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { canTenantWide } from '@/auth/permissions';
import { accountingWorkspace } from '@/modules/accounting/accounting-module';
import { loadReportContext } from '@/modules/accounting/reports/report-context';
import { reportNotes } from '@/modules/accounting/reports/report-rules';

export const metadata: Metadata = { title: 'Reports' };

const EYEBROW = accountingWorkspace.name;
const DESCRIPTION =
  'Read-only reports derived from the posted ledger. Export and printing come in a later release.';
const FORBIDDEN_DESCRIPTION = 'Reports need the report view permission.';

/** The reports hub (R22): links to each report, and makes no report read. */
export default async function ReportsHubPage() {
  const context = await loadReportContext();
  const header = <PageHeader eyebrow={EYEBROW} title="Reports" description={DESCRIPTION} />;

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

  const notes = reportNotes({
    scope: context.scope,
    branchId: null,
    branchName: null,
    dropped: false,
  });
  const chartLinked = canTenantWide(context.holder, 'gl_account.view');

  return (
    <>
      {header}
      <PageStack>
        {notes.map((text) => (
          <Alert key={text} severity="info" role="note">
            {text}
          </Alert>
        ))}
        <Box
          sx={{
            display: 'grid',
            gap: PAGE_GAP,
            gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' },
          }}
        >
          <ReportCard
            title="Trial balance"
            sentence="Each account's opening, movement and closing balance for a period or a date window."
            href="/accounting/reports/trial-balance"
            linkText="Open trial balance"
          />
          <ReportCard
            title="Balance sheet"
            sentence="Assets, liabilities and equity as of a date."
            href="/accounting/reports/balance-sheet"
            linkText="Open balance sheet"
          />
          <ReportCard
            title="Income statement"
            sentence="Income and expenses over a period or a date window, with net income."
            href="/accounting/reports/income-statement"
            linkText="Open income statement"
          />
          <ReportCard
            title="Cash flow statement"
            sentence="Where cash came from and went over a period or a date window."
            href="/accounting/reports/cash-flow"
            linkText="Open cash flow statement"
          />
          <ReportCard
            title="Changes in equity"
            sentence="How each part of equity moved over a period or a date window."
            href="/accounting/reports/changes-in-equity"
            linkText="Open changes in equity"
          />
          <ReportCard
            title="Account roll-up"
            sentence="Each account with its sub-accounts, over a period or a date window."
            href="/accounting/reports/rollup"
            linkText="Open account roll-up"
          />
          <SectionCard title="Account ledger">
            <Box sx={{ display: 'grid', gap: 2, px: 4, py: 3 }}>
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                Open an account&apos;s ledger from the trial balance, the roll-up or a statement.
              </Typography>
              {chartLinked && (
                <Link component={NextLink} href="/accounting/accounts" underline="hover">
                  Chart of accounts
                </Link>
              )}
            </Box>
          </SectionCard>
        </Box>
      </PageStack>
    </>
  );
}

function ReportCard({
  title,
  sentence,
  href,
  linkText,
}: {
  title: string;
  sentence: string;
  href: string;
  linkText: string;
}) {
  return (
    <SectionCard title={title}>
      <Box sx={{ display: 'grid', gap: 2, px: 4, py: 3 }}>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {sentence}
        </Typography>
        <Link component={NextLink} href={href} underline="hover">
          {linkText}
        </Link>
      </Box>
    </SectionCard>
  );
}
