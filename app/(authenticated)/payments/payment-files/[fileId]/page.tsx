import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import DescriptionOutlined from '@mui/icons-material/DescriptionOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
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
import { FileDownload } from '@/modules/members/record/components/file-download';
import { accountPath } from '@/modules/payments/accounts/settlement-account-rules';
import { getAccount } from '@/modules/payments/accounts/settlement-account-service';
import { PaymentFileActions } from '@/modules/payments/payment-files/components/payment-file-actions-bar';
import {
  countOfPayouts,
  PAYMENT_FILE_LABELS,
  PAYMENT_FILE_TONES,
  paymentFileActs,
  paymentFileDownloadPath,
  paymentFilePath,
  PAYMENT_FILES_PATH,
  preparesFiles,
} from '@/modules/payments/payment-files/payment-file-rules';
import {
  getPaymentFile,
  readPaymentFileSwitch,
  readProgress,
} from '@/modules/payments/payment-files/payment-file-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import {
  viewsPaymentFiles,
  viewsSettlementAccounts,
} from '@/modules/payments/payments-permissions';
import { PayoutTable } from '@/modules/payments/payouts/components/payout-table';
import { PAYOUT_STATUSES } from '@/modules/payments/payouts/payout-contract';
import { parsePayoutQuery } from '@/modules/payments/payouts/payout-query';
import { PAYOUT_LABELS } from '@/modules/payments/payouts/payout-rules';
import { listPayouts } from '@/modules/payments/payouts/payout-service';
import { formatCash } from '@/modules/payments/tills/till-rules';

export const metadata: Metadata = { title: 'Payment file' };

const SECTION = 'Paying members';

interface PaymentFilePageProps {
  params: Promise<{ fileId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One payment file: how far it is, the file itself, and the payouts in it. */
export default async function PaymentFilePage({ params, searchParams }: PaymentFilePageProps) {
  const { fileId } = await params;
  if (!UUID_PATTERN.test(fileId)) notFound();
  const search = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const { profile } = selected;
  const holder = permissionHolder(profile);
  if (!viewsPaymentFiles(holder)) {
    return <PaymentsProblem section={SECTION} title="Payment file" problem={null} />;
  }
  const read = await load(getPaymentFile(fileId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title="Payment file" problem={read.problem} />;
  }
  const file = read.value;
  const { status, decidedBy, decidedAt } = file;
  // A file that was rejected or withdrawn let its payouts go.
  const holds = status !== 'REJECTED' && status !== 'WITHDRAWN';
  const made = status === 'EXPORTED' || status === 'SETTLED';
  const { status: payoutStatus, page: pageNumber, size } = parsePayoutQuery(search);
  const [timeZone, person, secondPerson, account, progressRead, payouts] = await Promise.all([
    getOrganisationTimeZone(),
    readPeople(
      [file.proposedBy, decidedBy].filter((id) => id !== null),
      profile,
    ),
    readPaymentFileSwitch(file, profile.user_id, holder),
    viewsSettlementAccounts(holder) ? load(getAccount(file.accountId)) : null,
    holds && status !== 'PENDING' ? readProgress(fileId) : null,
    holds
      ? load(
          listPayouts({
            ...{ batchId: fileId, page: pageNumber, size },
            ...(payoutStatus && { status: payoutStatus }),
          }),
        )
      : null,
  ]);
  if (payouts?.ok) {
    const page = lastPageIfPastEnd(payouts.value.page);
    if (page !== null) {
      redirect(
        hrefWith(paymentFilePath(fileId), search, { page: page === 0 ? null : String(page) }),
      );
    }
  }
  const progress = progressRead?.ok ? progressRead.value : null;
  const items = payouts?.ok ? payouts.value.items : [];
  const members = await readMembers(
    items.map(({ memberId }) => memberId),
    holder,
  );
  const { acts, note } = paymentFileActs(file, profile.user_id, holder, secondPerson, progress);
  const amount = formatCash(file.totalAmount, file.currencyCode);
  const at = (instant: string) => {
    const { date, time } = formatInstant(instant, timeZone);
    return `${date} · ${time}`;
  };
  const accountName = account?.ok ? account.value.name : `Account ${shortId(file.accountId)}`;
  const total = payouts?.ok ? payouts.value.page.totalItems : 0;
  const details: DescriptionItem[] = [
    {
      label: 'Paid from',
      value: account?.ok ? (
        <Link component={NextLink} href={accountPath(file.accountId)}>
          {accountName}
        </Link>
      ) : (
        accountName
      ),
    },
    { label: 'Put together by', value: `${person(file.proposedBy)} · ${at(file.proposedAt)}` },
    ...(decidedBy === null || decidedAt === null
      ? []
      : [
          {
            label:
              status === 'REJECTED'
                ? 'Rejected by'
                : status === 'WITHDRAWN'
                  ? 'Withdrawn by'
                  : 'Approved by',
            value: `${person(decidedBy)} · ${at(decidedAt)}`,
          },
        ]),
    ...(file.selfApproved
      ? [{ label: 'Second person', value: 'None: the institution lets one person do both' }]
      : []),
    ...(file.decisionReason === null ? [] : [{ label: 'Why', value: file.decisionReason }]),
    { label: 'Payment file ID', value: <CopyIdButton value={file.id} label="Payment file ID" /> },
  ];
  const booked = progress && progress.sent + progress.paid;
  const steps: DescriptionItem[] = [
    ...(progress === null
      ? []
      : [
          {
            label: 'Booked in the accounts',
            value: `${String((booked ?? 0) + progress.failed)} of ${countOfPayouts(file.payoutCount)}`,
          },
        ]),
    {
      label: 'The file',
      value: file.exportedAt === null ? 'Not made yet' : `Made ${at(file.exportedAt)}`,
    },
    ...(progress === null
      ? []
      : [
          {
            label: 'What became of them',
            value: `${String(progress.paid)} paid · ${String(progress.failed)} failed · ${String(progress.sent)} not known yet`,
          },
        ]),
  ];
  return (
    <>
      <RecordHero
        back={{ href: PAYMENT_FILES_PATH, label: 'Back to payment files' }}
        avatar={{ kind: 'icon', icon: <DescriptionOutlined /> }}
        eyebrow="Payments · Payment file"
        title={amount}
        subtitle={`${countOfPayouts(file.payoutCount)} · ${accountName}`}
        status={
          <StatusChip
            value={status}
            label={PAYMENT_FILE_LABELS[status]}
            tone={PAYMENT_FILE_TONES[status]}
          />
        }
        actions={
          acts.length > 0 ? (
            <PaymentFileActions
              fileId={file.id}
              subject={`the payment file of ${amount}`}
              acts={acts}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={note}
      />
      {/* A failed read is tried again too: the buttons wait for it. */}
      {(progressRead?.ok === false || (progress !== null && progress.waiting > 0)) && (
        <KeepCurrent />
      )}
      <PageStack>
        {(status === 'APPROVED' || made) && (
          <SectionCard title="How far it is">
            {progressRead?.ok === false && <ErrorState problem={progressRead.problem} />}
            <DescriptionList items={steps} />
          </SectionCard>
        )}
        {made && preparesFiles(holder) && (
          <SectionCard
            title="The file to send"
            description="It names members and their accounts, and every download is recorded. Send it only to the bank or the mobile money service, and delete your copy afterwards."
          >
            <Box sx={{ px: 4, py: 3 }}>
              <FileDownload
                path={paymentFileDownloadPath(file.id)}
                name="the payment file"
                fileName={`payment-file-${shortId(file.id)}.csv`}
                refusals={{
                  forbidden: "You don't have permission to download payment files.",
                  'document_store.unavailable':
                    "Files can't be opened just now. Try again in a few minutes.",
                }}
              />
            </Box>
          </SectionCard>
        )}
        <SectionCard title="The payment file" description={`Times are in ${timeZone}.`}>
          <DescriptionList items={details} />
        </SectionCard>
        {payouts === null ? (
          <Alert severity="info" role="note">
            Its payouts wait again, and can be put in another file.
          </Alert>
        ) : (
          <ListNavigationProvider>
            <Paper sx={{ overflow: 'hidden', position: 'relative' }}>
              <ListToolbar
                timeZone={timeZone}
                resultLabel={payouts.ok ? countOfPayouts(total) : ''}
                fields={[
                  {
                    kind: 'select',
                    name: 'status',
                    label: 'Status',
                    allLabel: 'All statuses',
                    // A payout in a file is never cancelled.
                    options: PAYOUT_STATUSES.filter((value) => value !== 'CANCELLED').map(
                      (value) => ({ value, label: PAYOUT_LABELS[value] }),
                    ),
                  },
                ]}
              />
              <ListNavigationProgress />
              <ListBusyRegion>
                {!payouts.ok ? (
                  <ErrorState problem={payouts.problem} />
                ) : items.length === 0 ? (
                  <EmptyState
                    title="No payouts"
                    description="No payouts in this file match the filter."
                  />
                ) : (
                  <PayoutTable payouts={items} members={members} timeZone={timeZone} />
                )}
                {payouts.ok && <TablePaginationBar page={payouts.value.page} />}
              </ListBusyRegion>
            </Paper>
          </ListNavigationProvider>
        )}
      </PageStack>
    </>
  );
}
