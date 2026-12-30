import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import RequestQuoteOutlined from '@mui/icons-material/RequestQuoteOutlined';
import Alert from '@mui/material/Alert';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatInstant, shortId } from '@/lib/format';
import { readPeople } from '@/modules/members/changes/change-people';
import { KeepCurrent } from '@/modules/members/imports/components/keep-current';
import { accountPath } from '@/modules/payments/accounts/settlement-account-rules';
import { getAccount } from '@/modules/payments/accounts/settlement-account-service';
import { DIFFERENCES_PATH } from '@/modules/payments/differences/difference-rules';
import { DayFigures } from '@/modules/payments/my-till/components/day-figures';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { viewsSettlementAccounts, viewsStatements } from '@/modules/payments/payments-permissions';
import { FindingTable } from '@/modules/payments/statements/components/finding-table';
import { LineTable } from '@/modules/payments/statements/components/line-table';
import { MatchAgain } from '@/modules/payments/statements/components/statement-actions-bar';
import { LINE_RESULTS } from '@/modules/payments/statements/statement-contract';
import { parseLineQuery } from '@/modules/payments/statements/statement-query';
import {
  importsStatements,
  LINE_RESULT_LABELS,
  lineFigures,
  matchesStatements,
  MAX_FINDINGS,
  NEW_STATEMENT_PATH,
  periodOf,
  STATEMENT_STATUS_LABELS,
  STATEMENT_TONES,
  statementPath,
  STATEMENTS_PATH,
} from '@/modules/payments/statements/statement-rules';
import {
  countLines,
  getStatement,
  listStatementLines,
} from '@/modules/payments/statements/statement-service';
import { formatCash } from '@/modules/payments/tills/till-rules';

export const metadata: Metadata = { title: 'Statement' };

const SECTION = 'Statements';

interface StatementPageProps {
  params: Promise<{ importId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One imported statement: what became of each line, or why the file was not accepted. */
export default async function StatementPage({ params, searchParams }: StatementPageProps) {
  const { importId } = await params;
  if (!UUID_PATTERN.test(importId)) notFound();
  const search = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const { profile } = selected;
  const holder = permissionHolder(profile);
  if (!viewsStatements(holder)) {
    return <PaymentsProblem section={SECTION} title="Statement" problem={null} />;
  }
  const read = await load(getStatement(importId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title="Statement" problem={read.problem} />;
  }
  const statement = read.value;
  const { status, uploadedBy, closingBalance, findings } = statement;
  const accepted = status === 'PARSED' || status === 'MATCHED';
  const query = parseLineQuery(search);
  const [timeZone, person, account, counts, lines] = await Promise.all([
    getOrganisationTimeZone(),
    readPeople(uploadedBy === null ? [] : [uploadedBy], profile),
    viewsSettlementAccounts(holder) ? load(getAccount(statement.accountId)) : null,
    accepted ? countLines(importId) : null,
    accepted ? load(listStatementLines(importId, query)) : null,
  ]);
  if (lines?.ok) {
    const page = lastPageIfPastEnd(lines.value.page);
    if (page !== null) {
      redirect(
        hrefWith(statementPath(importId), search, { page: page === 0 ? null : String(page) }),
      );
    }
  }
  const accountName = account?.ok ? account.value.name : `Account ${shortId(statement.accountId)}`;
  const currencyCode = account?.ok ? account.value.currencyCode : null;
  const days = periodOf(statement);
  const { date, time } = formatInstant(statement.uploadedAt, timeZone);
  const total = lines?.ok ? lines.value.page.totalItems : 0;
  const details: DescriptionItem[] = [
    {
      label: 'Account',
      value: account?.ok ? (
        <Link component={NextLink} href={accountPath(statement.accountId)}>
          {accountName}
        </Link>
      ) : (
        accountName
      ),
    },
    { label: 'Days', value: days },
    {
      label: uploadedBy === null ? 'Imported' : 'Imported by',
      value: [uploadedBy === null ? null : person(uploadedBy), date, time]
        .filter((part) => part !== null)
        .join(' · '),
    },
    ...(closingBalance === null || currencyCode === null
      ? []
      : [{ label: 'Balance at the end', value: formatCash(closingBalance, currencyCode) }]),
    { label: 'Statement ID', value: <CopyIdButton value={statement.id} label="Statement ID" /> },
  ];
  const contextOrganisationId = selected.context.organization.id;
  return (
    <>
      <RecordHero
        back={{ href: STATEMENTS_PATH, label: 'Back to statements' }}
        avatar={{ kind: 'icon', icon: <RequestQuoteOutlined /> }}
        eyebrow="Payments · Statement"
        title={accountName}
        subtitle={`Statement for ${days}`}
        status={
          <StatusChip
            value={status}
            label={STATEMENT_STATUS_LABELS[status]}
            tone={STATEMENT_TONES[status]}
          />
        }
        actions={
          status === 'PARSED' && matchesStatements(holder) ? (
            <MatchAgain
              statementId={statement.id}
              subject={`the statement of ${accountName}`}
              contextOrganisationId={contextOrganisationId}
            />
          ) : status === 'REFUSED' && importsStatements(holder) ? (
            <HeaderActions
              subject={`the statement of ${accountName}`}
              primary={{
                id: 'import',
                label: 'Import a corrected file',
                href: `${NEW_STATEMENT_PATH}?account=${statement.accountId}`,
              }}
            />
          ) : undefined
        }
        note={
          status === 'REFUSED'
            ? 'This file was not accepted. Nothing from it was kept, and the file was destroyed.'
            : undefined
        }
      />
      {status === 'UPLOADED' && <KeepCurrent />}
      <PageStack>
        {status === 'UPLOADED' && (
          <Alert severity="info" role="note">
            The file is being read. This page keeps itself up to date.
          </Alert>
        )}
        {status === 'PARSED' && (
          <Alert severity="info" role="note">
            The lines are compared with your records in the background, right after the file is read
            and again every night, so reload the page in a few minutes. What still doesn’t agree
            then is settled under{' '}
            <Link
              component={NextLink}
              underline="always"
              href={`${DIFFERENCES_PATH}?settlement_account_id=${statement.accountId}`}
            >
              Differences
            </Link>
            .
          </Alert>
        )}
        {counts !== null && <DayFigures figures={lineFigures(statement, counts)} />}
        {status === 'REFUSED' && (
          <SectionCard
            title="What is wrong"
            description={
              findings.length >= MAX_FINDINGS
                ? `Only the first ${String(MAX_FINDINGS)} problems are listed.`
                : undefined
            }
          >
            <FindingTable findings={findings} />
          </SectionCard>
        )}
        {lines !== null && (
          <ListNavigationProvider>
            <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
              <ListToolbar
                timeZone={timeZone}
                resultLabel={lines.ok ? `${String(total)} ${total === 1 ? 'line' : 'lines'}` : ''}
                fields={[
                  {
                    kind: 'select',
                    name: 'match_status',
                    label: 'Show',
                    allLabel: 'Every line',
                    options: LINE_RESULTS.map((value) => ({
                      value,
                      label: LINE_RESULT_LABELS[value],
                    })),
                  },
                ]}
              />
              <ListNavigationProgress />
              <ListBusyRegion>
                {!lines.ok ? (
                  <ErrorState problem={lines.problem} />
                ) : lines.value.items.length === 0 ? (
                  <EmptyState
                    title="No lines"
                    description={
                      query.result === undefined
                        ? 'Every line of this file was in an earlier one, or it had none.'
                        : 'No lines ended this way.'
                    }
                  />
                ) : (
                  <LineTable lines={lines.value.items} currencyCode={currencyCode} />
                )}
                {lines.ok && <TablePaginationBar page={lines.value.page} />}
              </ListBusyRegion>
            </Paper>
          </ListNavigationProvider>
        )}
        <SectionCard title="The statement" description={`Times are in ${timeZone}.`}>
          <DescriptionList items={details} />
        </SectionCard>
      </PageStack>
    </>
  );
}
