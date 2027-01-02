import type { ReactNode } from 'react';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder, type PermissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { load, type Loaded } from '@/lib/api/load';
import { getBranchIndex, getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import type { Page } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { offsetLoans } from '@/modules/lending/offsets/offset-service';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { viewsPayouts } from '@/modules/payments/payments-permissions';
import { RecordProblem } from '@/components/data-display/record-problem';
import { familyInfo, type DepositFamily } from '../../families';
import { OFFSET_STATUSES, REFUND_STATUSES } from '../leaving-contract';
import {
  OFFSET_LABELS,
  OFFSETS_PATH,
  parseLeavingQuery,
  payAgain,
  REFUND_LABELS,
  REFUNDS_PATH,
  scopedNote,
} from '../leaving-rules';
import { listOffsets, listRefunds, nomineeNames } from '../leaving-service';
import { OffsetTable, RefundTable } from './leaving-table';

export interface LeavingListPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

interface FrameProps {
  read: Loaded<Page<unknown>>;
  holder: PermissionHolder;
  family: DepositFamily;
  families: readonly DepositFamily[];
  timeZone: string;
  things: readonly [one: string, many: 'refunds' | 'requests'];
  statuses: { value: string; label: string }[];
  empty: { title: string; description: string };
  note?: string;
  children: ReactNode;
}

/** The toolbar, notes and paging around either table. */
function Frame({ read, holder, family, families, timeZone, things, ...rest }: FrameProps) {
  const total = read.ok ? read.value.page.totalItems : 0;
  const notes = [
    ...(canTenantWide(holder, familyInfo(family).accountView) ? [] : [scopedNote(things[1])]),
    ...(rest.note === undefined ? [] : [rest.note]),
  ];
  return (
    <ListNavigationProvider>
      <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
        <ListToolbar
          timeZone={timeZone}
          resultLabel={read.ok ? `${String(total)} ${things[total === 1 ? 0 : 1]}` : ''}
          fields={[
            ...(families.length < 2
              ? []
              : [
                  {
                    kind: 'select' as const,
                    name: 'family',
                    label: 'Kind of account',
                    defaultValue: familyInfo(family).slug,
                    options: families.map((each) => ({
                      value: familyInfo(each).slug,
                      label: familyInfo(each).title,
                    })),
                  },
                ]),
            {
              kind: 'select',
              name: 'status',
              label: 'Status',
              allLabel: 'All statuses',
              options: rest.statuses,
            },
          ]}
        />
        <ListNavigationProgress />
        <ListBusyRegion>
          {notes.length > 0 && (
            <Box sx={{ display: 'grid', gap: 1.5, px: 4, py: 3 }}>
              {notes.map((note) => (
                <Alert key={note} severity="info" role="note">
                  {note}
                </Alert>
              ))}
            </Box>
          )}
          {!read.ok ? (
            <ErrorState problem={read.problem} />
          ) : read.value.items.length === 0 ? (
            <EmptyState {...rest.empty} />
          ) : (
            rest.children
          )}
          {read.ok && <TablePaginationBar page={read.value.page} />}
        </ListBusyRegion>
      </Paper>
    </ListNavigationProvider>
  );
}

const optionsOf = <Value extends string>(values: readonly Value[], labels: Record<Value, string>) =>
  values.map((value) => ({ value, label: labels[value] }));

/** Sends a page past the last one to the last one. */
function keepInside(path: string, params: URLSearchParams, read: Loaded<Page<unknown>>) {
  const last = read.ok ? lastPageIfPastEnd(read.value.page) : null;
  if (last !== null) {
    redirect(hrefWith(path, params, { page: last === 0 ? null : String(last) }));
  }
}

/** What members who left were paid back, a page at a time. */
export async function RefundListPage({ searchParams }: LeavingListPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const query = parseLeavingQuery(params, holder);
  if (query === null) return <RecordProblem subject="Refunds" problem={null} />;
  const { family, refundStatus: status } = query;
  const [read, timeZone, branches] = await Promise.all([
    load(listRefunds(family, { ...query, status })),
    getOrganisationTimeZone(),
    getBranchIndex(),
  ]);
  keepInside(REFUNDS_PATH, params, read);
  const items = read.ok ? read.value.items : [];
  const [members, nominees] = await Promise.all([
    readMembers(
      items.map(({ memberId }) => memberId),
      holder,
    ),
    nomineeNames(items),
  ]);
  const { branch, organization } = selected.context;
  return (
    <Frame
      {...query}
      {...{ read, holder, timeZone }}
      things={['refund', 'refunds']}
      statuses={optionsOf(REFUND_STATUSES, REFUND_LABELS)}
      note="Sent means a payout was made. If it doesn't arrive, the money comes back here as still owed."
      empty={{
        title: 'No refunds',
        description:
          status === undefined
            ? 'When a member’s exit is completed, what is sent to them or their nominees shows here.'
            : 'No refunds match this status.',
      }}
    >
      <RefundTable
        {...{ family, members, nominees, timeZone }}
        refunds={items}
        branchName={(id) => branches.get(id)?.name ?? `branch ${shortId(id)}`}
        opensPayouts={viewsPayouts(holder)}
        acts={(refund) => payAgain(family, refund, holder, branch?.id ?? null)}
        contextOrganisationId={organization.id}
      />
    </Frame>
  );
}

/** Loans that are to be paid from deposits or savings, a page at a time. */
export async function OffsetListPage({ searchParams }: LeavingListPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const query = parseLeavingQuery(params, holder);
  if (query === null) return <RecordProblem subject="Loan offsets" problem={null} />;
  const { family, offsetStatus: status } = query;
  const [read, timeZone] = await Promise.all([
    load(listOffsets(family, { ...query, status })),
    getOrganisationTimeZone(),
  ]);
  keepInside(OFFSETS_PATH, params, read);
  const items = read.ok ? read.value.items : [];
  const [members, loans] = await Promise.all([
    readMembers(
      items.map(({ memberId }) => memberId),
      holder,
    ),
    offsetLoans(
      items.map(({ loan }) => loan),
      holder,
    ),
  ]);
  return (
    <Frame
      {...query}
      {...{ read, holder, timeZone }}
      things={['request', 'requests']}
      statuses={optionsOf(OFFSET_STATUSES, OFFSET_LABELS)}
      note="Paying a loan from this money is asked on the loan. Open a request to approve it, reject it or take it back."
      empty={{
        title: 'No loan offsets',
        description:
          status === undefined
            ? 'When somebody asks to pay a member’s loan from this money, the request shows here.'
            : 'No requests match this status.',
      }}
    >
      <OffsetTable {...{ family, members, loans, timeZone }} offsets={items} />
    </Frame>
  );
}
