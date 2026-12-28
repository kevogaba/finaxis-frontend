import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import DifferenceOutlined from '@mui/icons-material/DifferenceOutlined';
import Alert from '@mui/material/Alert';
import Link from '@mui/material/Link';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { formatDecimal, trimTrailingZeros } from '@/lib/accounting/money';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import { canReadPostedJournals } from '@/modules/accounting/posted-journals/posted-rules';
import { readPeople } from '@/modules/members/changes/change-people';
import { carriesForward } from '@/modules/payments/carry-forward/carry-rules';
import { holdOnDay } from '@/modules/payments/carry-forward/carry-service';
import { HoldsTheDay } from '@/modules/payments/carry-forward/components/holds-the-day';
import { accountPath } from '@/modules/payments/accounts/settlement-account-rules';
import { getAccount } from '@/modules/payments/accounts/settlement-account-service';
import { SettleForm } from '@/modules/payments/differences/components/settle-form';
import {
  answersFor,
  DIFFERENCES_PATH,
  lateness,
  PROBLEM_HELP,
  PROBLEM_LABELS,
  RECORD_LABELS,
  RESOLUTION_LABELS,
  settlesDifferences,
} from '@/modules/payments/differences/difference-rules';
import {
  filesOfAmount,
  getDifference,
  recordOf,
} from '@/modules/payments/differences/difference-service';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { viewsSettlementAccounts, viewsStatements } from '@/modules/payments/payments-permissions';
import { readToday } from '@/modules/payments/receipts/receipt-service';
import { statementPath } from '@/modules/payments/statements/statement-rules';
import { formatCash } from '@/modules/payments/tills/till-rules';

export const metadata: Metadata = { title: 'Difference' };

const SECTION = 'Statements';
const TITLE = 'Difference';

interface DifferencePageProps {
  params: Promise<{ differenceId: string }>;
}

/** One difference: what the statement and the books say, and what somebody makes of it. */
export default async function DifferencePage({ params }: DifferencePageProps) {
  const { differenceId } = await params;
  if (!UUID_PATTERN.test(differenceId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const { profile } = selected;
  const holder = permissionHolder(profile);
  if (!viewsStatements(holder)) {
    return <PaymentsProblem section={SECTION} title={TITLE} problem={null} />;
  }
  const read = await load(getDifference(differenceId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title={TITLE} problem={read.problem} />;
  }
  const { difference, line } = read.value;
  const { open, problem, settledBy, settledAt, resolution, journalId } = difference;
  const settles = open && settlesDifferences(holder);
  const timeZone = await getOrganisationTimeZone();
  const [today, person, account, record, madeFiles] = await Promise.all([
    readToday(),
    readPeople(settledBy === null ? [] : [settledBy], profile),
    viewsSettlementAccounts(holder) ? load(getAccount(difference.accountId)) : null,
    recordOf(difference, holder),
    settles ? filesOfAmount(read.value, holder, timeZone) : null,
  ]);
  const files = madeFiles?.ok ? madeFiles.value : [];
  const accountName = account?.ok ? account.value.name : `Account ${shortId(difference.accountId)}`;
  const currencyCode = account?.ok ? account.value.currencyCode : null;
  const money = (amount: string) =>
    currencyCode === null
      ? formatDecimal(trimTrailingZeros(amount))
      : formatCash(amount, currencyCode);
  const answers = settles ? answersFor(read.value, holder, files.length > 0) : [];
  const { late, left } = await holdOnDay(difference, today, holder);
  const subject = { kind: 'DIFFERENCE' as const, id: difference.id };
  const statementId = line?.statementId ?? difference.statementId;

  const found: DescriptionItem[] = [
    {
      label: 'Account',
      value: account?.ok ? (
        <Link component={NextLink} href={accountPath(difference.accountId)}>
          {accountName}
        </Link>
      ) : (
        accountName
      ),
    },
    ...(line === null
      ? []
      : [
          {
            label: line.direction === 'IN' ? 'Came in' : 'Went out',
            value: `${money(line.amount)} on ${formatBusinessDate(line.bookedOn, 'short')}`,
          },
          {
            label: 'What the statement says',
            value:
              [line.details, line.counterparty, line.reference].filter(Boolean).join(' · ') ||
              'Nothing more',
          },
        ]),
    ...(difference.record === null
      ? []
      : [
          {
            label: 'In our records',
            value:
              record === null ? (
                `${RECORD_LABELS[difference.record.kind]} ${shortId(difference.record.id)}`
              ) : (
                <>
                  <Link component={NextLink} href={record.href}>
                    {record.name}
                  </Link>
                  {`, ${money(record.amount)}`}
                </>
              ),
          },
        ]),
    ...(statementId === null
      ? []
      : [
          {
            label: 'Statement',
            value: (
              <Link component={NextLink} href={statementPath(statementId)}>
                Open the statement
              </Link>
            ),
          },
        ]),
    { label: 'Found on', value: formatBusinessDate(difference.foundOn, 'short') },
    {
      label: 'Settle by',
      value:
        difference.settleBy === null
          ? 'No last day is set'
          : formatBusinessDate(difference.settleBy, 'short'),
    },
    ...(difference.escalatedOn === null
      ? []
      : [
          {
            label: 'Raised to management',
            value: formatBusinessDate(difference.escalatedOn, 'short'),
          },
        ]),
    { label: 'Difference ID', value: <CopyIdButton value={difference.id} label="Difference ID" /> },
  ];
  const at = settledAt === null ? null : formatInstant(settledAt, timeZone);
  const outcome: DescriptionItem[] = [
    {
      label: 'Outcome',
      value: resolution === null ? 'It settled itself' : RESOLUTION_LABELS[resolution],
    },
    ...(journalId === null
      ? []
      : [
          {
            label: 'Journal',
            value: canReadPostedJournals(holder) ? (
              <Link component={NextLink} href={`/accounting/journals/${journalId}`}>
                Open the journal
              </Link>
            ) : (
              shortId(journalId)
            ),
          },
        ]),
    {
      label: settledBy === null ? 'Settled' : 'Settled by',
      value: [settledBy === null ? null : person(settledBy), at?.date, at?.time]
        .filter(Boolean)
        .join(' · '),
    },
    ...(difference.note === null ? [] : [{ label: 'Note', value: difference.note }]),
  ];
  return (
    <>
      <RecordHero
        back={{ href: DIFFERENCES_PATH, label: 'Back to differences' }}
        avatar={{ kind: 'icon', icon: <DifferenceOutlined /> }}
        eyebrow="Payments · Difference"
        title={PROBLEM_LABELS[problem]}
        subtitle={line === null ? accountName : `${accountName}, ${money(line.amount)}`}
        status={
          open ? (
            <StatusChip
              value="OPEN"
              label={late === 0 ? 'To settle' : lateness(late)}
              tone={late === 0 ? 'warning' : 'error'}
            />
          ) : (
            <StatusChip value="RESOLVED" label="Settled" tone="success" />
          )
        }
      />
      <PageStack>
        {open && (
          <Alert severity="info" role="note">
            {PROBLEM_HELP[problem]}
          </Alert>
        )}
        {!open && difference.involved && (
          <Alert severity="warning" role="note">
            Whoever settled this had a part in the money. The institution allows that in its
            settings.
          </Alert>
        )}
        {left !== null && (
          <HoldsTheDay
            subject={subject}
            name={PROBLEM_LABELS[problem]}
            left={left}
            carries={carriesForward(holder)}
            contextOrganisationId={selected.context.organization.id}
          />
        )}
        <SectionCard title="What was found">
          <DescriptionList items={found} />
        </SectionCard>
        {!open && (
          <SectionCard title="How it was settled" description={`Times are in ${timeZone}.`}>
            <DescriptionList items={outcome} />
          </SectionCard>
        )}
        {madeFiles?.ok === false && (
          <SectionCard
            title="Payment files"
            description="The payment files the bank may have paid as this one amount couldn’t be read. Reload the page to choose one of them."
          >
            <ErrorState problem={madeFiles.problem} />
          </SectionCard>
        )}
        {answers.length > 0 && (
          <SectionCard
            title="Settle it"
            description="This moves no money. It takes somebody who didn’t record this money, import the statement, or post to this account since it was last compared."
          >
            <SettleForm
              differenceId={difference.id}
              answers={answers}
              direction={line?.direction}
              files={files}
              contextOrganisationId={selected.context.organization.id}
            />
          </SectionCard>
        )}
      </PageStack>
    </>
  );
}
