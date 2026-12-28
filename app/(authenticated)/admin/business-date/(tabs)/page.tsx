import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import EventOutlined from '@mui/icons-material/EventOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import NextLink from '@/components/navigation/next-link';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone, resolveUserNames } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { toSearchParams } from '@/lib/api/query-string';
import { formatBusinessDate } from '@/lib/format';
import {
  failingBlockingChecks,
  problemName,
  readinessLabel,
} from '@/modules/administration/business-date/readiness-rules';
import {
  availableBusinessDateActions,
  ENDS_DAY,
} from '@/modules/administration/business-date/business-date-rules';
import {
  asksToEndDay,
  dayGate,
  overridePath,
} from '@/modules/administration/business-date/override-rules';
import {
  newestOverrides,
  readOverrideSwitch,
} from '@/modules/administration/business-date/override-service';
import { AskToEndDay } from '@/modules/administration/business-date/components/ask-to-end-day';
import {
  getBusinessDate,
  getCobReadiness,
  listBusinessDateHistory,
} from '@/modules/administration/business-date/business-date-service';
import {
  BUSINESS_DATE_FOCUS_FALLBACK_ID,
  BusinessDateActions,
} from '@/modules/administration/business-date/components/business-date-actions';
import { ReadinessCard } from '@/modules/administration/business-date/components/readiness-card';
import { BusinessDateHistoryTable } from '@/modules/administration/business-date/components/business-date-history-table';

export const metadata: Metadata = { title: 'Business date' };

const HISTORY_PAGE_SIZE = 20;

interface BusinessDatePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

function hrefWith(params: URLSearchParams, changes: Record<string, string | null>): string {
  const next = new URLSearchParams(params);
  Object.entries(changes).forEach(([key, value]) => {
    if (value === null) next.delete(key);
    else next.set(key, value);
  });
  const query = next.toString();
  return query ? `/admin/business-date?${query}` : '/admin/business-date';
}

export default async function BusinessDatePage({ searchParams }: BusinessDatePageProps) {
  const params = toSearchParams(await searchParams);
  const paging = parsePaging(params, HISTORY_PAGE_SIZE);
  // No page-level session check: every read below goes through apiGet -> backendApi ->
  // getKeycloakAccessToken, which throws BackendApiError(401) without a Better Auth session, and
  // load() sends that to /login. The (authenticated) layout validates the session too.
  const [current, history, selected, timeZone] = await Promise.all([
    load(getBusinessDate()),
    load(listBusinessDateHistory(paging)),
    getCurrentContextProfile(),
    getOrganisationTimeZone(),
  ]);

  // A bookmarked ?page= past the end of a shrunk result set (audit's page uses the same guard).
  if (history.ok) {
    const redirectPage = lastPageIfPastEnd(history.value.page);
    if (redirectPage !== null) {
      redirect(hrefWith(params, { page: redirectPage === 0 ? null : String(redirectPage) }));
    }
  }

  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  // I2: lets a Server Action refuse a stale submit if the user switched organisation elsewhere.
  const contextOrganisationId =
    selected.kind === 'resolved' ? selected.context.organization.id : undefined;
  // Readiness is for the people who can start close of business, and only while the date is open
  // (a CLOSING or CLOSED date has nothing left to start). A failed read leaves the page working.
  const day = current.ok && current.value.status === 'OPEN' ? current.value.date : null;
  const [readiness, overrides, secondPerson] = await Promise.all([
    day !== null && asksToEndDay(holder) ? load(getCobReadiness()) : null,
    day !== null ? load(newestOverrides()) : null,
    readOverrideSwitch(holder),
  ]);
  const failing = readiness?.ok ? failingBlockingChecks(readiness.value) : [];
  const requests = overrides?.ok ? overrides.value.items : [];
  // Without the checks the page can't tell, so it offers what ends the day and the platform decides.
  const gate =
    day === null
      ? { kind: 'free' as const }
      : dayGate(
          failing.map(({ code }) => code),
          requests,
          day,
          {
            userId: selected.kind === 'resolved' ? selected.profile.user_id : '',
            secondPerson,
          },
        );
  const mayEnd = gate.kind === 'free' || gate.kind === 'authorised';
  // Whoever decides a request may not read the checks, so it is told from the requests.
  const waiting = requests.find(({ date, status }) => date === day && status === 'PENDING');
  const left = failing.map(readinessLabel).join('; ');
  const notice =
    gate.kind === 'authorised'
      ? {
          text: 'A colleague agreed that this day may end with things unfinished.',
          href: overridePath(gate.override.id),
        }
      : gate.kind === 'operator'
        ? {
            text: 'You agreed that this day may end with things unfinished, so a colleague has to end it.',
            href: overridePath(gate.override.id),
          }
        : waiting
          ? {
              // The checks below name them already, for a reader who sees those.
              text: readiness
                ? 'Somebody asked to end this day with things unfinished.'
                : `Somebody asked to end this day with things unfinished: ${waiting.failedChecks.map(problemName).join('; ')}.`,
              href: overridePath(waiting.id),
            }
          : null;
  const actorNames = history.ok
    ? await resolveUserNames(
        history.value.items.flatMap((entry) => (entry.actorUserId ? [entry.actorUserId] : [])),
      )
    : new Map<string, string>();

  return (
    <PageStack>
      {current.ok ? (
        <SectionCard
          title="Current business date"
          actions={
            <>
              <BusinessDateActions
                actions={availableBusinessDateActions(current.value.status, holder).filter(
                  (id) => mayEnd || !ENDS_DAY.includes(id),
                )}
                currentDate={current.value.date}
                unfinished={
                  gate.kind === 'authorised' ? `These stay unfinished: ${left}.` : undefined
                }
                contextOrganisationId={contextOrganisationId}
              />
              {gate.kind === 'blocked' && (
                <AskToEndDay
                  unfinished={`These would stay unfinished: ${left}.`}
                  contextOrganisationId={contextOrganisationId}
                />
              )}
            </>
          }
        >
          <Box
            sx={{ px: 4, py: 5, display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 3 }}
          >
            <EventOutlined color="primary" aria-hidden="true" />
            <Typography
              id={BUSINESS_DATE_FOCUS_FALLBACK_ID}
              component="p"
              variant="h3"
              tabIndex={-1}
            >
              {formatBusinessDate(current.value.date, 'long')}
            </Typography>
            <StatusChip value={current.value.status} />
          </Box>
        </SectionCard>
      ) : (
        <Paper>
          <ErrorState problem={current.problem} />
        </Paper>
      )}
      {notice && (
        <Alert severity="info" role="note">
          {notice.text}{' '}
          <Link component={NextLink} href={notice.href} underline="always">
            Open the request
          </Link>
        </Alert>
      )}
      {readiness && (
        <ReadinessCard
          holder={holder}
          readiness={readiness.ok ? readiness.value : null}
          problem={readiness.ok ? undefined : readiness.problem}
        />
      )}
      <SectionCard
        title="History"
        description="Every advance and close-of-business step, newest first."
      >
        {!history.ok ? (
          <ErrorState problem={history.problem} />
        ) : (
          <>
            {history.value.items.length === 0 ? (
              <EmptyState
                title="No business date changes yet"
                description="Advances and close-of-business steps appear here."
              />
            ) : (
              <BusinessDateHistoryTable
                entries={history.value.items}
                actorNames={actorNames}
                timeZone={timeZone}
              />
            )}
            <TablePaginationBar page={history.value.page} />
          </>
        )}
      </SectionCard>
    </PageStack>
  );
}
