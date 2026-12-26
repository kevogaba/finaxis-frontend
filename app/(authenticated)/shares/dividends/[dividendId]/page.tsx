import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import PaymentsOutlined from '@mui/icons-material/PaymentsOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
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
import { trimTrailingZeros } from '@/lib/accounting/money';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, formatInstant } from '@/lib/format';
import { PAYOUT_ROUTES } from '@/modules/administration/bylaws/bylaw-contract';
import {
  DIVIDEND_BASIS_LABELS,
  DIVIDEND_ELIGIBILITY_LABELS,
} from '@/modules/administration/bylaws/bylaw-rules';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { KeepCurrent } from '@/modules/members/imports/components/keep-current';
import { FileDownload } from '@/modules/members/record/components/file-download';
import { DOCUMENT_REFUSALS } from '@/modules/members/record/documents-rules';
import { DividendActionsMenu } from '@/modules/shares/dividends/components/dividend-actions-menu';
import { DividendAllocationsTable } from '@/modules/shares/dividends/components/dividend-allocations-table';
import { DividendProblem } from '@/modules/shares/dividends/components/dividend-problem';
import { DividendReadiness } from '@/modules/shares/dividends/components/dividend-readiness';
import type { Dividend, DividendTotals } from '@/modules/shares/dividends/dividend-contract';
import { parseAllocationQuery } from '@/modules/shares/dividends/dividend-query';
import {
  approvalEffect,
  dividendActs,
  dividendPath,
  dividendTitle,
  DIVIDEND_STATUS_LABELS,
  DIVIDEND_STATUS_TONES,
  DIVIDENDS_PATH,
  evidencePath,
  isWorking,
  payOutEffect,
  payoutRouteLabel,
  preparesDividends,
  readiness,
} from '@/modules/shares/dividends/dividend-rules';
import {
  dividendProductNames,
  getDividend,
  getDividendTotals,
  listAllocations,
  readDividendSwitch,
} from '@/modules/shares/dividends/dividend-service';
import { formatShareAmount } from '@/modules/shares/products/share-product-rules';
import { viewsShareAccounts } from '@/modules/shares/shares-permissions';

export const metadata: Metadata = { title: 'Dividend' };

interface DividendPageProps {
  params: Promise<{ dividendId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

const accounts = (count: number) => `${String(count)} ${count === 1 ? 'account' : 'accounts'}`;

/** What it costs, before the approval at today's tax, after it as posted and as paid. */
function costItems(totals: DividendTotals): DescriptionItem[] {
  const money = (amount: string) => formatShareAmount(amount, totals.currencyCode);
  const { gross, taxPercent, tax, afterTax, arrearsToShares, net, paidOut, stillOwed } = totals;
  return [
    { label: 'Dividend', value: `${money(gross.amount)} for ${accounts(gross.accounts)}` },
    {
      label: 'Tax',
      value:
        tax === null || taxPercent === null
          ? 'Not in the regulatory pack yet'
          : `${money(tax)} (${trimTrailingZeros(taxPercent)}%)`,
    },
    ...(net === null
      ? [{ label: 'Members get', value: afterTax === null ? '—' : money(afterTax) }]
      : [
          { label: 'Paid for unpaid shares', value: money(arrearsToShares ?? '0') },
          { label: 'Members get', value: money(net) },
        ]),
    ...paidOut.map(({ route, accounts: count, amount }) => ({
      label: `Paid as: ${payoutRouteLabel(route).toLowerCase()}`,
      value: `${money(amount)} for ${accounts(count)}`,
    })),
    ...(stillOwed === null
      ? []
      : [
          {
            label: 'Still owed to members',
            value: `${money(stillOwed.amount)} for ${accounts(stillOwed.accounts)}`,
          },
        ]),
  ];
}

/** Who did what to it, in order. */
function historyItems(
  dividend: Dividend,
  person: (id: string) => string,
  timeZone: string,
): DescriptionItem[] {
  const by = (who: string, at: string | null) => {
    if (at === null) return person(who);
    const { date, time } = formatInstant(at, timeZone);
    return `${person(who)}, ${date} · ${time}`;
  };
  const { submittedBy, approvedBy, reversedBy, regulatorReference } = dividend;
  return [
    { label: 'Prepared by', value: by(dividend.createdBy, dividend.createdAt) },
    ...(submittedBy === null
      ? []
      : [{ label: 'Submitted by', value: by(submittedBy, dividend.submittedAt) }]),
    ...(regulatorReference === null
      ? []
      : [{ label: 'Regulator’s approval', value: regulatorReference }]),
    ...(approvedBy === null
      ? []
      : [
          {
            label: 'Approved by',
            value: `${by(approvedBy, dividend.approvedAt)}${dividend.selfApproved ? ' (also prepared or submitted it)' : ''}`,
          },
        ]),
    ...(reversedBy === null
      ? []
      : [{ label: 'Reversed by', value: by(reversedBy, dividend.reversedAt) }]),
    ...(dividend.reversalReason === null
      ? []
      : [{ label: 'Reason for reversing', value: dividend.reversalReason }]),
    { label: 'Dividend ID', value: <CopyIdButton value={dividend.id} label="Dividend ID" /> },
  ];
}

export default async function DividendPage({ params, searchParams }: DividendPageProps) {
  const [{ dividendId }, rawParams] = await Promise.all([params, searchParams]);
  if (!UUID_PATTERN.test(dividendId)) notFound();
  const search = toSearchParams(rawParams);
  const query = parseAllocationQuery(search);
  const [read, selected, timeZone] = await Promise.all([
    load(getDividend(dividendId)),
    getCurrentContextProfile(),
    getOrganisationTimeZone(),
  ]);
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <DividendProblem title="Dividend" problem={read.problem} />;
  }
  if (selected.kind !== 'resolved') return null;
  const dividend = read.value;
  const { status, source, computing, totalDeclared } = dividend;
  const { profile, context } = selected;
  const holder = permissionHolder(profile);
  const worked = !computing && totalDeclared !== null;
  const [totals, allocations, secondPerson, person, productName] = await Promise.all([
    worked ? load(getDividendTotals(dividendId)) : null,
    worked ? load(listAllocations(dividendId, query)) : null,
    readDividendSwitch(dividend, profile.user_id, holder),
    readPeople(
      [dividend.createdBy, dividend.submittedBy, dividend.approvedBy, dividend.reversedBy],
      profile,
    ),
    dividendProductNames(holder),
  ]);
  if (allocations?.ok) {
    const lastPage = lastPageIfPastEnd(allocations.value.page);
    if (lastPage !== null) {
      redirect(
        hrefWith(dividendPath(dividendId), search, {
          page: lastPage === 0 ? null : String(lastPage),
        }),
      );
    }
  }
  const cost = totals?.ok ? totals.value : null;
  const members = await readMembers(
    allocations?.ok ? allocations.value.items.map(({ memberId }) => memberId) : [],
    holder,
  );
  const { acts, note } = dividendActs(
    dividend,
    cost,
    { userId: profile.user_id, holder },
    secondPerson,
  );
  const posted = status === 'POSTED' || status === 'REVERSED';
  const prepares = preparesDividends(holder);
  const download = dividend.evidenceAttached && (
    <FileDownload
      path={`/api/tenant/dividends/${dividendId}/capital-evidence`}
      name="the proof of capital"
      fileName="proof-of-capital"
      refusals={DOCUMENT_REFUSALS}
    />
  );
  return (
    <>
      {isWorking(dividend) && <KeepCurrent />}
      <RecordHero
        back={{ href: DIVIDENDS_PATH, label: 'Back to dividends' }}
        avatar={{ kind: 'icon', icon: <PaymentsOutlined /> }}
        eyebrow="Shares · Dividend"
        title={dividendTitle(dividend)}
        subtitle={
          source === null
            ? 'The surplus it came from was reversed.'
            : `${formatShareAmount(source.amount, source.currencyCode)} set aside at the general meeting of ${formatBusinessDate(source.agmDate, 'short')}`
        }
        status={
          <StatusChip
            value={status}
            label={DIVIDEND_STATUS_LABELS[status]}
            tone={DIVIDEND_STATUS_TONES[status]}
          />
        }
        actions={
          acts.length > 0 && (
            <DividendActionsMenu
              dividendId={dividendId}
              acts={acts}
              approval={cost ? approvalEffect(cost) : ''}
              payOut={payOutEffect(cost?.deductsShareArrears === true)}
              paidBefore={(cost?.paidOut.length ?? 0) > 0}
              contextOrganisationId={context.organization.id}
            />
          )
        }
        note={note}
      />
      <PageStack>
        {status === 'DRAFT' && dividend.returnReason !== null && (
          <Alert severity="warning">{`Returned: ${dividend.returnReason}`}</Alert>
        )}
        {status === 'DRAFT' && (
          <SectionCard title="Before submitting">
            <DividendReadiness
              items={readiness(dividend)}
              evidenceAction={
                <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
                  {download}
                  {prepares && (
                    <Button
                      component={NextLink}
                      href={evidencePath(dividendId)}
                      size="small"
                      variant={dividend.evidenceAttached ? 'text' : 'outlined'}
                    >
                      {dividend.evidenceAttached ? 'Replace file' : 'Attach file'}
                    </Button>
                  )}
                </Box>
              }
            />
          </SectionCard>
        )}
        {totals && (
          <SectionCard
            title="What it comes to"
            description={
              posted
                ? undefined
                : 'The tax is at the rate in force now. Approving it fixes the rate.'
            }
          >
            {totals.ok ? (
              <DescriptionList items={costItems(totals.value)} />
            ) : (
              <ErrorState problem={totals.problem} />
            )}
          </SectionCard>
        )}
        <SectionCard title="How it is worked out" description="From the by-laws and these rates.">
          <DescriptionList
            items={[
              ...dividend.rates.map(({ productId, ratePercent }) => ({
                label: productName(productId),
                value: `${trimTrailingZeros(ratePercent)}%`,
              })),
              { label: 'Worked out on', value: DIVIDEND_BASIS_LABELS[dividend.basis] },
              { label: 'Who earns it', value: DIVIDEND_ELIGIBILITY_LABELS[dividend.eligibility] },
            ]}
          />
        </SectionCard>
        {allocations && (
          <ListNavigationProvider>
            <SectionCard title="By account" description="What each share account earns.">
              {posted && (
                <ListToolbar
                  timeZone="UTC"
                  resultLabel={allocations.ok ? accounts(allocations.value.page.totalItems) : ''}
                  fields={[
                    {
                      kind: 'select',
                      name: 'payout_route',
                      label: 'Paid as',
                      allLabel: 'All',
                      options: PAYOUT_ROUTES.map((value) => ({
                        value,
                        label: payoutRouteLabel(value),
                      })),
                    },
                  ]}
                />
              )}
              <ListNavigationProgress />
              <ListBusyRegion>
                {!allocations.ok ? (
                  <ErrorState problem={allocations.problem} />
                ) : allocations.value.items.length === 0 ? (
                  <EmptyState
                    title="No accounts"
                    description={
                      query.route === undefined
                        ? 'No share account earns anything at these rates.'
                        : 'No account was paid this way. Clear the filter to see them all.'
                    }
                  />
                ) : (
                  <DividendAllocationsTable
                    rows={allocations.value.items}
                    posted={posted}
                    members={members}
                    linked={viewsShareAccounts(holder)}
                  />
                )}
                {allocations.ok && <TablePaginationBar page={allocations.value.page} />}
              </ListBusyRegion>
            </SectionCard>
          </ListNavigationProvider>
        )}
        {status !== 'DRAFT' && download && (
          <SectionCard
            title="Proof of capital"
            description="What shows the society still has the capital it must keep."
          >
            <Box sx={{ p: 4.5 }}>{download}</Box>
          </SectionCard>
        )}
        <SectionCard title="Details" description={`Who prepared and decided it (${timeZone}).`}>
          <DescriptionList items={historyItems(dividend, person, timeZone)} />
        </SectionCard>
      </PageStack>
    </>
  );
}
