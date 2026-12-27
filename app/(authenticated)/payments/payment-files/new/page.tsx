import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar } from '@/components/data-display/list-toolbar';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getBranchIndex, getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd, parsePaging } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import { formatInstant, shortId } from '@/lib/format';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { ChoosePayouts } from '@/modules/payments/payment-files/components/choose-payouts';
import { parsePayFrom } from '@/modules/payments/payment-files/payment-file-query';
import {
  channelOf,
  NEW_PAYMENT_FILE_PATH,
  preparesFiles,
} from '@/modules/payments/payment-files/payment-file-rules';
import { payingAccounts } from '@/modules/payments/payment-files/payment-file-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { viewsSettlementAccounts } from '@/modules/payments/payments-permissions';
import { payoutSource } from '@/modules/payments/payouts/payout-rules';
import { listPayouts } from '@/modules/payments/payouts/payout-service';

const TITLE = 'Make a payment file';
const SECTION = 'Paying members';

export const metadata: Metadata = { title: TITLE };

interface NewPaymentFilePageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Choosing the account that pays, then the payouts it pays. */
export default async function NewPaymentFilePage({ searchParams }: NewPaymentFilePageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!preparesFiles(holder) || !viewsSettlementAccounts(holder)) {
    return (
      <PaymentsProblem
        section={SECTION}
        title={TITLE}
        problem={null}
        heading="You can't make a payment file"
        description="It takes the permissions to prepare payouts and to see the institution's bank accounts, for every branch."
      />
    );
  }
  const paying = await payingAccounts();
  if (!paying.ok) {
    return <PaymentsProblem section={SECTION} title={TITLE} problem={paying.problem} />;
  }
  const { accounts, truncated } = paying.value;
  const chosen = accounts.find(({ id }) => id === parsePayFrom(params)) ?? null;
  const channel = chosen && channelOf(chosen.kind);
  const [payouts, branches, timeZone] = await Promise.all([
    channel ? load(listPayouts({ ...parsePaging(params, 50), status: 'PENDING', channel })) : null,
    getBranchIndex(),
    getOrganisationTimeZone(),
  ]);
  if (payouts?.ok) {
    const page = lastPageIfPastEnd(payouts.value.page);
    if (page !== null) {
      redirect(hrefWith(NEW_PAYMENT_FILE_PATH, params, { page: page === 0 ? null : String(page) }));
    }
  }
  const items = payouts?.ok ? payouts.value.items : [];
  const members = await readMembers(
    items.map(({ memberId }) => memberId),
    holder,
  );
  const total = payouts?.ok ? payouts.value.page.totalItems : 0;
  return (
    <>
      <PageHeader
        eyebrow={`Payments · ${SECTION}`}
        title={TITLE}
        description="One file pays many members through a bank or a mobile money service. A second person approves it first."
      />
      {accounts.length === 0 ? (
        <Paper>
          <EmptyState
            title={
              truncated
                ? 'None of the first 100 accounts can pay by file'
                : 'No account can pay by file yet'
            }
            description={
              truncated
                ? 'The institution has more accounts than this page looks through. Only the first 100, by code, are looked at. Give one of them a layout for payment files, under its settings.'
                : 'Give a bank account or a mobile money float a layout for payment files, under its settings.'
            }
          />
        </Paper>
      ) : (
        <ListNavigationProvider>
          <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
            <ListToolbar
              timeZone={timeZone}
              resultLabel={
                payouts?.ok ? `${String(total)} waiting ${total === 1 ? 'payout' : 'payouts'}` : ''
              }
              fields={[
                {
                  kind: 'select',
                  name: 'account_id',
                  label: 'Pay from',
                  allLabel: 'Choose an account',
                  discardsUnsaved: true,
                  options: accounts.map(({ id, name }) => ({ value: id, label: name })),
                },
              ]}
            />
            <ListNavigationProgress />
            <ListBusyRegion>
              {truncated && (
                <Box sx={{ px: 4, pt: 3 }}>
                  <Alert severity="info" role="note">
                    Only accounts among the first 100 are listed under Pay from.
                  </Alert>
                </Box>
              )}
              {chosen === null || payouts === null ? (
                <EmptyState
                  title="Choose the account that pays"
                  description="A bank account pays the payouts by bank, and a mobile money float those by mobile money."
                />
              ) : !payouts.ok ? (
                <ErrorState problem={payouts.problem} />
              ) : items.length === 0 ? (
                <EmptyState
                  title="Nothing waits to be paid from this account"
                  description="A payout shows here as soon as the money is released to the member."
                />
              ) : (
                <>
                  <Box sx={{ px: 4, py: 3 }}>
                    <Alert severity="info" role="note">
                      A member can only be paid by file where an account of theirs was approved. See{' '}
                      <Link
                        component={NextLink}
                        href="/payments/payout-accounts"
                        underline="always"
                      >
                        where members are paid
                      </Link>
                      .
                    </Alert>
                  </Box>
                  <ChoosePayouts
                    // Another account pays other payouts, so nothing stays ticked.
                    key={chosen.id}
                    accountId={chosen.id}
                    accountName={chosen.name}
                    currencyCode={chosen.currencyCode}
                    contextOrganisationId={selected.context.organization.id}
                    choices={items.map((payout) => ({
                      id: payout.id,
                      number: payout.number,
                      member:
                        members.get(payout.memberId)?.displayName ??
                        `Member ${shortId(payout.memberId)}`,
                      branch:
                        branches.get(payout.branchId)?.name ?? `Branch ${shortId(payout.branchId)}`,
                      source: payoutSource(payout.sourceModule),
                      asked: formatInstant(payout.requestedAt, timeZone).date,
                      amount: payout.amount,
                      taken: payout.batchId !== null,
                    }))}
                  />
                </>
              )}
              {payouts?.ok && <TablePaginationBar page={payouts.value.page} />}
            </ListBusyRegion>
          </Paper>
        </ListNavigationProvider>
      )}
    </>
  );
}
