import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import BadgeOutlined from '@mui/icons-material/BadgeOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, permissionHolder } from '@/auth/permissions';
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
import { EMPLOYERS_PATH } from '@/modules/members/employers/employer-rules';
import { KeepCurrent } from '@/modules/members/imports/components/keep-current';
import { EMPLOYER_VIEW } from '@/modules/members/members-permissions';
import { FileDownload } from '@/modules/members/record/components/file-download';
import { CycleActions } from '@/modules/payments/check-off/components/cycle-actions-bar';
import { RemittanceTable } from '@/modules/payments/check-off/components/remittance-tables';
import { ListLineTable } from '@/modules/payments/check-off/components/list-line-table';
import { LEFT_OUT, parseListLineQuery } from '@/modules/payments/check-off/cycle-query';
import {
  CHECK_OFF_PATH,
  CYCLE_STATUS_LABELS,
  CYCLE_TONES,
  cycleActs,
  cyclePath,
  downloadsList,
  FAILURES,
  listFigures,
  listFilePath,
  monthOf,
  preparesCheckOff,
} from '@/modules/payments/check-off/cycle-rules';
import { getCycle, listListLines, namedLines } from '@/modules/payments/check-off/cycle-service';
import { importsRemittances, isUnfinished } from '@/modules/payments/check-off/remittance-rules';
import { latestRemittances } from '@/modules/payments/check-off/remittance-service';
import { DayFigures } from '@/modules/payments/my-till/components/day-figures';
import { viewsCheckOff } from '@/modules/payments/payments-permissions';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { LAST_DAY } from '@/modules/payments/receipts/receive-form';
import { businessToday, employerNames } from '@/modules/payments/receipts/receipt-service';

export const metadata: Metadata = { title: 'Month' };

const SECTION = 'Check-off';

interface CyclePageProps {
  params: Promise<{ cycleId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One month of one employer: the list it is sent, and who isn't on it. */
export default async function CyclePage({ params, searchParams }: CyclePageProps) {
  const { cycleId } = await params;
  if (!UUID_PATTERN.test(cycleId)) notFound();
  const search = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const { profile } = selected;
  const holder = permissionHolder(profile);
  if (!viewsCheckOff(holder)) {
    return <PaymentsProblem section={SECTION} title="Month" problem={null} />;
  }
  const read = await load(getCycle(cycleId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title="Month" problem={read.problem} />;
  }
  const cycle = read.value;
  const { status, employerId, period, currencyCode, list, failure, openedBy, closedAt } = cycle;
  const query = parseListLineQuery(search);
  // A list that couldn't be made still says who was left out.
  const hasLines = status !== 'BUILDING' && (list !== null || failure !== null);
  const answered = list !== null && status !== 'BUILDING';
  const [timeZone, person, names, today, lines, files] = await Promise.all([
    getOrganisationTimeZone(),
    readPeople(openedBy === null ? [] : [openedBy], profile),
    employerNames([employerId], holder),
    businessToday(),
    hasLines ? load(listListLines(cycleId, query)) : null,
    answered ? load(latestRemittances(cycleId)) : null,
  ]);
  if (lines?.ok) {
    const page = lastPageIfPastEnd(lines.value.page);
    if (page !== null) {
      redirect(hrefWith(cyclePath(cycleId), search, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = lines?.ok ? lines.value.items : [];
  const [members, paid] = await Promise.all([
    readMembers(
      items.map(({ memberId }) => memberId),
      holder,
    ),
    namedLines(items, holder),
  ]);
  const employer = names.get(employerId) ?? `Employer ${shortId(employerId)}`;
  const month = monthOf(period);
  const at = (instant: string) => {
    const { date, time } = formatInstant(instant, timeZone);
    return `${date} · ${time}`;
  };
  const latest = files?.ok ? files.value.items : [];
  // An unfinished file holds the month: no new list, and it isn't closed.
  const held = latest.some(isUnfinished);
  const total = lines?.ok ? lines.value.page.totalItems : 0;
  const details: DescriptionItem[] = [
    {
      label: 'Employer',
      value: canAnywhere(holder, EMPLOYER_VIEW) ? (
        <Link component={NextLink} href={`${EMPLOYERS_PATH}/${employerId}`}>
          {employer}
        </Link>
      ) : (
        employer
      ),
    },
    { label: 'Month', value: month },
    {
      label: 'Started',
      value: [openedBy === null ? null : person(openedBy), at(cycle.openedAt)]
        .filter((part) => part !== null)
        .join(' · '),
    },
    ...(list === null ? [] : [{ label: 'List made', value: at(list.madeAt) }]),
    ...(closedAt === null ? [] : [{ label: 'Closed', value: at(closedAt) }]),
    { label: 'Month ID', value: <CopyIdButton value={cycle.id} label="Month ID" /> },
  ];
  return (
    <>
      <RecordHero
        back={{ href: CHECK_OFF_PATH, label: 'Back to check-off' }}
        avatar={{ kind: 'icon', icon: <BadgeOutlined /> }}
        eyebrow="Payments · Check-off"
        title={`${employer}, ${month}`}
        status={
          <StatusChip
            value={status}
            label={CYCLE_STATUS_LABELS[status]}
            tone={CYCLE_TONES[status]}
          />
        }
        actions={
          <CycleActions
            cycleId={cycleId}
            subject={`${employer}, ${month}`}
            acts={held ? [] : cycleActs(cycle, today, holder)}
            imports={files?.ok === true && importsRemittances(cycle, latest[0], holder)}
            answered={latest.length > 0}
            contextOrganisationId={selected.context.organization.id}
          />
        }
      />
      {status === 'BUILDING' && <KeepCurrent />}
      <PageStack>
        {today === LAST_DAY && preparesCheckOff(holder) && status !== 'CLOSED' && (
          <Alert severity="warning" role="note">
            The business date couldn’t be read, so this page can’t offer to make the list or close
            the month.
          </Alert>
        )}
        {status === 'BUILDING' && (
          <Alert severity="info" role="note">
            The list is being made. This page keeps itself up to date.
          </Alert>
        )}
        {status === 'OPEN' && (
          <Alert severity={failure === null ? 'info' : 'warning'} role="note">
            {failure === null
              ? 'This month has no list yet.'
              : `The list couldn’t be made. ${FAILURES[failure]}`}
          </Alert>
        )}
        {list !== null && status !== 'BUILDING' && <DayFigures figures={listFigures(cycle)} />}
        {downloadsList(cycle, holder) && (
          <SectionCard
            title="The list to send"
            description={`One line for each member. It names them and what they pay, and every download is recorded. Send it only to ${employer}, and delete your copy afterwards.`}
          >
            <Box sx={{ px: 4, py: 3 }}>
              <FileDownload
                path={listFilePath(cycleId)}
                name="the list"
                fileName={`deductions-${shortId(cycleId)}.csv`}
                refusals={{
                  forbidden: "You don't have permission to download the list.",
                  'document_store.unavailable':
                    "Files can't be opened just now. Try again in a few minutes.",
                }}
              />
            </Box>
          </SectionCard>
        )}
        {files !== null && (!files.ok || latest.length > 0) && (
          <SectionCard
            title="What they deducted"
            description={
              files.ok && files.value.page.totalItems > latest.length
                ? `The latest ${String(latest.length)} of ${String(files.value.page.totalItems)} files.`
                : 'The files the employer sent back.'
            }
          >
            {files.ok ? (
              <RemittanceTable files={latest} timeZone={timeZone} />
            ) : (
              <ErrorState problem={files.problem} />
            )}
          </SectionCard>
        )}
        {lines !== null && (
          <ListNavigationProvider>
            <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
              <ListToolbar
                timeZone={timeZone}
                resultLabel={
                  !lines.ok
                    ? ''
                    : query.leftOut
                      ? `${total.toLocaleString('en')} left out`
                      : `${total.toLocaleString('en')} ${total === 1 ? 'line' : 'lines'}`
                }
                fields={[
                  {
                    kind: 'select',
                    name: 'show',
                    label: 'Show',
                    allLabel: 'On the list',
                    options: [{ value: LEFT_OUT, label: 'Left out' }],
                  },
                ]}
              />
              <ListNavigationProgress />
              <ListBusyRegion>
                {!lines.ok ? (
                  <ErrorState problem={lines.problem} />
                ) : items.length === 0 ? (
                  <EmptyState
                    title={query.leftOut ? 'Nobody was left out' : 'Nobody is on the list'}
                    description={
                      query.leftOut
                        ? 'Everyone who works there and owes something is on the list.'
                        : 'Choose Left out to see who works there and why they aren’t on it.'
                    }
                  />
                ) : (
                  <ListLineTable
                    lines={paid}
                    members={members}
                    leftOut={query.leftOut}
                    currencyCode={currencyCode}
                  />
                )}
                {lines.ok && <TablePaginationBar page={lines.value.page} />}
              </ListBusyRegion>
            </Paper>
          </ListNavigationProvider>
        )}
        <SectionCard title="The month" description={`Times are in ${timeZone}.`}>
          <DescriptionList items={details} />
        </SectionCard>
      </PageStack>
    </>
  );
}
