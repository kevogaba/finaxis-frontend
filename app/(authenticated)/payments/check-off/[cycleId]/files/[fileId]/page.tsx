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
import { readMembers } from '@/modules/members/data-requests/request-service';
import { KeepCurrent } from '@/modules/members/imports/components/keep-current';
import { RemittanceActions } from '@/modules/payments/check-off/components/remittance-actions-bar';
import {
  ComparisonTable,
  PeopleTable,
} from '@/modules/payments/check-off/components/remittance-tables';
import { cyclePath, monthOf } from '@/modules/payments/check-off/cycle-rules';
import { getCycle } from '@/modules/payments/check-off/cycle-service';
import { DIFFERENCES } from '@/modules/payments/check-off/remittance-contract';
import { parseRemittanceLineQuery } from '@/modules/payments/check-off/remittance-query';
import {
  DIFFERENCE_LABELS,
  explainRemittanceFinding,
  REMITTANCE_LABELS,
  REMITTANCE_TONES,
  remittanceActs,
  remittanceFigures,
  remittancePath,
} from '@/modules/payments/check-off/remittance-rules';
import {
  getRemittance,
  getRemittanceSummary,
  listRemittanceLines,
  readShortfallSwitch,
} from '@/modules/payments/check-off/remittance-service';
import { DayFigures } from '@/modules/payments/my-till/components/day-figures';
import { viewsCheckOff, viewsReceipts } from '@/modules/payments/payments-permissions';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { receiptPath } from '@/modules/payments/receipts/receipt-rules';
import { employerNames, getReceipt } from '@/modules/payments/receipts/receipt-service';
import { FindingTable } from '@/modules/payments/statements/components/finding-table';
import { MAX_FINDINGS } from '@/modules/payments/statements/statement-rules';
import { formatCash } from '@/modules/payments/tills/till-rules';

export const metadata: Metadata = { title: 'Employer file' };

const SECTION = 'Check-off';
const TITLE = 'Employer file';

interface RemittancePageProps {
  params: Promise<{ cycleId: string; fileId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What an employer says it deducted, how that compares with what was asked, and who was credited. */
export default async function RemittancePage({ params, searchParams }: RemittancePageProps) {
  const { cycleId, fileId } = await params;
  if (!UUID_PATTERN.test(cycleId) || !UUID_PATTERN.test(fileId)) notFound();
  const search = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const { profile } = selected;
  const holder = permissionHolder(profile);
  if (!viewsCheckOff(holder)) {
    return <PaymentsProblem section={SECTION} title={TITLE} problem={null} />;
  }
  const [read, cycle] = await Promise.all([load(getRemittance(fileId)), load(getCycle(cycleId))]);
  for (const one of [read, cycle]) {
    if (one.ok) continue;
    if (one.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title={TITLE} problem={one.problem} />;
  }
  if (!read.ok || !cycle.ok || read.value.cycleId !== cycleId) notFound();
  const file = read.value;
  const { status, currencyCode, findings, receiptId, uploadedBy, submittedBy, decidedBy } = file;
  const { employerId, period } = cycle.value;
  const query = parseRemittanceLineQuery(search);
  const compared = file.amount !== null;
  const [timeZone, person, names, secondPerson, summary, lines, receipt] = await Promise.all([
    getOrganisationTimeZone(),
    readPeople(
      [uploadedBy, submittedBy, decidedBy].filter((id) => id !== null),
      profile,
    ),
    employerNames([employerId], holder),
    status === 'PENDING' ? readShortfallSwitch(holder) : ('unknown' as const),
    compared ? load(getRemittanceSummary(fileId)) : null,
    compared ? load(listRemittanceLines(fileId, query)) : null,
    receiptId !== null && viewsReceipts(holder) ? load(getReceipt(receiptId)) : null,
  ]);
  if (lines?.ok) {
    const page = lastPageIfPastEnd(lines.value.page);
    if (page !== null) {
      redirect(
        hrefWith(remittancePath(cycleId, fileId), search, {
          page: page === 0 ? null : String(page),
        }),
      );
    }
  }
  const items = lines?.ok ? lines.value.items : [];
  const members = await readMembers(
    items.flatMap(({ memberId }) => (memberId === null ? [] : [memberId])),
    holder,
  );
  const employer = names.get(employerId) ?? `Employer ${shortId(employerId)}`;
  const month = monthOf(period);
  const at = (instant: string) => {
    const { date, time } = formatInstant(instant, timeZone);
    return `${date} · ${time}`;
  };
  const byAt = (who: string, when: string | null) =>
    [person(who), when === null ? null : at(when)].filter((part) => part !== null).join(' · ');
  const { acts, note } = remittanceActs(file, profile.user_id, holder, secondPerson);
  const total = lines?.ok ? lines.value.page.totalItems : 0;
  const details: DescriptionItem[] = [
    {
      label: 'Month',
      value: (
        <Link component={NextLink} href={cyclePath(cycleId)}>
          {`${employer}, ${month}`}
        </Link>
      ),
    },
    ...(receiptId === null
      ? []
      : [
          {
            label: 'Their payment',
            value: receipt?.ok ? (
              <Link component={NextLink} href={receiptPath(receiptId)}>
                {`Receipt ${receipt.value.receipt.number}`}
              </Link>
            ) : (
              `Receipt ${shortId(receiptId)}`
            ),
          },
        ]),
    { label: 'Imported by', value: byAt(uploadedBy, file.uploadedAt) },
    ...(submittedBy === null
      ? []
      : [{ label: 'Joined to the payment by', value: byAt(submittedBy, file.submittedAt) }]),
    ...(decidedBy === null
      ? []
      : [
          {
            label: 'Decided by',
            value: `${byAt(decidedBy, file.decidedAt)}${file.selfApproved ? ' · approved by the person who asked' : ''}`,
          },
        ]),
    ...(file.reason === null ? [] : [{ label: 'Reason', value: file.reason }]),
    ...(file.creditedAt === null
      ? []
      : [{ label: 'Everybody credited', value: at(file.creditedAt) }]),
    { label: 'File ID', value: <CopyIdButton value={file.id} label="File ID" /> },
  ];
  const people = file.unpaidCount === 1 ? 'person' : 'people';
  return (
    <>
      <RecordHero
        back={{ href: cyclePath(cycleId), label: 'Back to the month' }}
        avatar={{ kind: 'icon', icon: <RequestQuoteOutlined /> }}
        eyebrow="Payments · Check-off"
        title={`What ${employer} deducted`}
        subtitle={month}
        status={
          <StatusChip
            value={status}
            label={REMITTANCE_LABELS[status]}
            tone={REMITTANCE_TONES[status]}
          />
        }
        actions={
          <RemittanceActions
            cycleId={cycleId}
            remittanceId={fileId}
            subject={`the file of ${employer}, ${month}`}
            outcome={`${formatCash(file.unpaidAmount, currencyCode)} stays unpaid for ${file.unpaidCount.toLocaleString('en')} ${people}`}
            acts={acts}
            contextOrganisationId={selected.context.organization.id}
          />
        }
        note={
          status === 'REFUSED'
            ? 'This file was not accepted. Nothing from it was kept, and the file was destroyed.'
            : note
        }
      />
      {(status === 'UPLOADED' || status === 'APPROVED') && <KeepCurrent />}
      <PageStack>
        {status === 'UPLOADED' && (
          <Alert severity="info" role="note">
            The file is being read. This page keeps itself up to date.
          </Alert>
        )}
        {status === 'APPROVED' && (
          <Alert severity="info" role="note">
            The members are being credited, about two thousand a minute. This page keeps itself up
            to date. The business day can’t end before everybody is credited.
          </Alert>
        )}
        {summary?.ok && <DayFigures figures={remittanceFigures(file, summary.value)} />}
        {status === 'REFUSED' && (
          <SectionCard
            title="What is wrong"
            description={
              findings.length >= MAX_FINDINGS
                ? `Only the first ${String(MAX_FINDINGS)} problems are listed.`
                : undefined
            }
          >
            <FindingTable findings={findings} explain={explainRemittanceFinding} />
          </SectionCard>
        )}
        {summary !== null && (
          <SectionCard
            title="Our list against their file"
            description="Choose a result to see who it is."
          >
            {summary.ok ? (
              <ComparisonTable
                totals={summary.value.totals}
                currencyCode={currencyCode}
                hrefOf={(difference) =>
                  `${remittancePath(cycleId, fileId)}?result=${difference}#people`
                }
              />
            ) : (
              <ErrorState problem={summary.problem} />
            )}
          </SectionCard>
        )}
        {lines !== null && (
          <ListNavigationProvider>
            <Paper id="people" sx={{ overflow: 'hidden', position: 'relative' }}>
              <ListToolbar
                timeZone={timeZone}
                resultLabel={
                  lines.ok
                    ? `${total.toLocaleString('en')} ${total === 1 ? 'person' : 'people'}`
                    : ''
                }
                fields={[
                  {
                    kind: 'select',
                    name: 'result',
                    label: 'Result',
                    allLabel: 'Every result',
                    options: DIFFERENCES.map((value) => ({
                      value,
                      label: DIFFERENCE_LABELS[value],
                    })),
                  },
                  {
                    kind: 'select',
                    name: 'unpaid',
                    label: 'Paid',
                    allLabel: 'Paid or not',
                    options: [{ value: 'true', label: 'Not paid' }],
                  },
                ]}
              />
              <ListNavigationProgress />
              <ListBusyRegion>
                {!lines.ok ? (
                  <ErrorState problem={lines.problem} />
                ) : items.length === 0 ? (
                  <EmptyState title="Nobody" description="Nobody matches what you chose." />
                ) : (
                  <PeopleTable
                    lines={items}
                    members={members}
                    currencyCode={currencyCode}
                    linksReceipts={viewsReceipts(holder)}
                  />
                )}
                {lines.ok && <TablePaginationBar page={lines.value.page} />}
              </ListBusyRegion>
            </Paper>
          </ListNavigationProvider>
        )}
        <SectionCard title="The file" description={`Times are in ${timeZone}.`}>
          <DescriptionList items={details} />
        </SectionCard>
      </PageStack>
    </>
  );
}
