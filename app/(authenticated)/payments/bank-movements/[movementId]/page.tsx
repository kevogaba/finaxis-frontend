import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import AccountBalanceOutlined from '@mui/icons-material/AccountBalanceOutlined';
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
import { load } from '@/lib/api/load';
import { getBranchIndex, getOrganisationTimeZone } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import { canReadPostedJournals } from '@/modules/accounting/posted-journals/posted-rules';
import { readPeople } from '@/modules/members/changes/change-people';
import { accountPath } from '@/modules/payments/accounts/settlement-account-rules';
import { lateness } from '@/modules/payments/differences/difference-rules';
import { MovementActions } from '@/modules/payments/movements/components/movement-actions-bar';
import type { MovementStatus } from '@/modules/payments/movements/movement-contract';
import {
  daysOverdue,
  MOVEMENT_LABELS,
  MOVEMENT_TONES,
  movementActs,
  MOVEMENTS_PATH,
  type Place,
} from '@/modules/payments/movements/movement-rules';
import { arrivalsOf, getMovement, readPlaces } from '@/modules/payments/movements/movement-service';
import { getMyTill } from '@/modules/payments/my-till/my-till-service';
import { operatesTills } from '@/modules/payments/payments-permissions';
import { PaymentsProblem } from '@/modules/payments/payments-problem';
import { businessToday } from '@/modules/payments/receipts/receipt-service';
import { formatCash, tillPath } from '@/modules/payments/tills/till-rules';
import { readTransferSwitch } from '@/modules/payments/transfers/transfer-service';

export const metadata: Metadata = { title: 'To and from the bank' };

const SECTION = 'To and from the bank';
const DECISIONS: Partial<Record<MovementStatus, string>> = {
  WITHDRAWN: 'Withdrawn by',
  REJECTED: 'Rejected by',
};

function PlaceLink({ place }: { place: Place }) {
  if (place.branchId === null) return place.name;
  return (
    <Link
      component={NextLink}
      href={place.kind === 'VAULT' ? tillPath(place.id) : accountPath(place.id)}
    >
      {place.name}
    </Link>
  );
}

/** One movement of money: who asked, who decided, and what shows that it arrived. */
export default async function MovementPage({
  params,
}: {
  params: Promise<{ movementId: string }>;
}) {
  const { movementId } = await params;
  if (!UUID_PATTERN.test(movementId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const read = await load(getMovement(movementId));
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return <PaymentsProblem section={SECTION} title="Movement" problem={read.problem} />;
  }
  const movement = read.value;
  const { status } = movement;
  const { profile, context } = selected;
  const holder = permissionHolder(profile);
  const counts =
    (status === 'APPROVED' && movement.from.kind === 'VAULT') ||
    (status === 'SENT' && movement.to.kind === 'VAULT');
  const [timeZone, today, branches, place, person, secondPerson, mine, arrivals] =
    await Promise.all([
      getOrganisationTimeZone(),
      businessToday(),
      getBranchIndex(),
      readPlaces([movement], holder),
      readPeople(
        [movement.requestedBy, movement.decidedBy, movement.receivedBy, movement.cancelledBy],
        profile,
      ),
      readTransferSwitch(
        { status: status === 'PENDING' ? status : 'APPROVED', requestedBy: movement.requestedBy },
        profile.user_id,
        holder,
      ),
      counts && operatesTills(holder) ? load(getMyTill()) : null,
      status === 'SENT' && movement.to.kind === 'ACCOUNT'
        ? arrivalsOf(movement.to.id, movement.amount, holder)
        : null,
    ]);
  const from = place(movement.from);
  const to = place(movement.to);
  const { acts, note } = movementActs(movement, {
    userId: profile.user_id,
    holder,
    selectedBranchId: context.branch?.id ?? null,
    from,
    to,
    branchName: (id) => branches.get(id)?.name ?? `Branch ${shortId(id)}`,
    secondPerson,
    mine: mine?.ok ? mine.value : null,
    shown: arrivals === null ? null : arrivals.ok ? arrivals.value.length > 0 : 'unread',
  });
  const by = (id: string | null, instant: string | null) => {
    if (id === null || instant === null) return null;
    const { date, time } = formatInstant(instant, timeZone);
    return `${person(id)} · ${date} · ${time}`;
  };
  const step = (label: string, value: DescriptionItem['value'] | null): DescriptionItem[] =>
    value === null ? [] : [{ label, value }];
  const journal = (label: string, id: string | null) =>
    step(
      label,
      id === null || !canReadPostedJournals(holder) ? null : (
        <Link component={NextLink} href={`/accounting/journals/${id}`}>
          Open the journal
        </Link>
      ),
    );
  const amount = formatCash(movement.amount, movement.currencyCode);
  const late = daysOverdue(movement, today);
  const decided = by(movement.decidedBy, movement.decidedAt);
  return (
    <>
      <RecordHero
        back={{ href: MOVEMENTS_PATH, label: 'Back to money to and from the bank' }}
        avatar={{ kind: 'icon', icon: <AccountBalanceOutlined /> }}
        eyebrow={`Payments · ${SECTION}`}
        title={amount}
        subtitle={`${from.name} to ${to.name}`}
        status={
          <StatusChip
            value={status}
            label={late > 0 ? `On its way, ${lateness(late)}` : MOVEMENT_LABELS[status]}
            tone={late > 0 ? 'error' : MOVEMENT_TONES[status]}
          />
        }
        actions={
          acts.length > 0 ? (
            <MovementActions
              movementId={movement.id}
              subject={`${amount} from ${from.name} to ${to.name}`}
              currencyCode={movement.currencyCode}
              acts={acts}
              sent={status === 'SENT'}
              fromVault={from.kind === 'VAULT'}
              arrivals={to.kind === 'VAULT' ? null : arrivals?.ok ? arrivals.value : []}
              contextOrganisationId={context.organization.id}
            />
          ) : undefined
        }
        note={note}
      />
      <PageStack>
        {arrivals?.ok === false && <ErrorState problem={arrivals.problem} />}
        <SectionCard title="The money">
          <DescriptionList
            items={[
              { label: 'Amount', value: amount },
              { label: 'From', value: <PlaceLink place={from} /> },
              { label: 'To', value: <PlaceLink place={to} /> },
              { label: 'Expected', value: formatBusinessDate(movement.expectedOn, 'long') },
              ...step("Bank's reference", movement.reference),
              ...journal('Leaving', movement.sentJournalId),
              ...journal('Arriving', movement.receivedJournalId),
              {
                label: 'Movement ID',
                value: <CopyIdButton value={movement.id} label="Movement ID" />,
              },
            ]}
          />
        </SectionCard>
        <SectionCard title="What happened" description={`Times are in ${timeZone}.`}>
          <DescriptionList
            items={[
              ...step('Asked by', by(movement.requestedBy, movement.requestedAt)),
              ...step('Reason for asking', movement.requestReason),
              ...step(
                DECISIONS[status] ?? 'Approved by',
                decided !== null && movement.selfApproved
                  ? `${decided} (who asked for it)`
                  : decided,
              ),
              ...step('Reason for rejecting', movement.decisionReason),
              ...step('Confirmed by', by(movement.receivedBy, movement.receivedAt)),
              ...step('Called off by', by(movement.cancelledBy, movement.cancelledAt)),
              ...step('Reason for calling it off', movement.cancelReason),
            ]}
          />
        </SectionCard>
      </PageStack>
    </>
  );
}
