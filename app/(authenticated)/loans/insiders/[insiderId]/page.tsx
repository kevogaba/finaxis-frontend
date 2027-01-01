import type { Metadata } from 'next';
import BadgeOutlined from '@mui/icons-material/BadgeOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { StatusChip } from '@/components/data-display/status-chip';
import { load } from '@/lib/api/load';
import { resolveUserNames } from '@/lib/api/lookups';
import { formatBusinessDate, shortId } from '@/lib/format';
import { switchForOwn } from '@/modules/administration/settings/settings-service';
import { DecisionDetails } from '@/modules/lending/components/decision-details';
import { ProposalDecision } from '@/modules/lending/components/proposal-decision';
import { InsiderEndActions } from '@/modules/lending/insiders/components/insider-end-actions';
import {
  approveInsider,
  rejectInsider,
  withdrawInsider,
} from '@/modules/lending/insiders/insider-actions';
import {
  askedBy,
  endActs,
  endLabel,
  insiderActs,
  INSIDERS_PATH,
  reasonLabel,
  viewsInsiders,
} from '@/modules/lending/insiders/insider-rules';
import { getInsider } from '@/modules/lending/insiders/insider-service';
import { readMembers } from '@/modules/members/data-requests/request-service';

export const metadata: Metadata = { title: 'Insider' };

const words = (hasLogin: boolean) => ({
  approve: {
    title: 'Approve this entry?',
    description: hasLogin
      ? "The board then decides on their loans, and their staff login can't decide on or pay out their own loan or a relative's."
      : 'The board then decides on their loans. The entry has no staff login, so if this person signs in to Finaxis, nothing stops them deciding on or paying out their own loan or a relative’s.',
    success: 'Insider approved',
  },
  reject: {
    title: 'Reject this entry?',
    description: 'The person is not added. The reason is kept on the record.',
    success: 'Entry rejected',
  },
  withdraw: {
    title: 'Withdraw this entry?',
    description: 'The person is not added. You can add them again.',
    success: 'Entry withdrawn',
  },
});

interface InsiderPageProps {
  params: Promise<{ insiderId: string }>;
}

/** One entry of the register: why the person is an insider, since when, and its decisions. */
export default async function InsiderPage({ params }: InsiderPageProps) {
  const { insiderId } = await params;
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const read = viewsInsiders(holder) ? await load(getInsider(insiderId)) : null;
  if (!read?.ok) {
    return (
      <RecordProblemPage
        eyebrow="Loans · Insiders"
        title="Insider"
        problem={read?.problem ?? null}
      />
    );
  }
  const insider = read.value;
  const { end, userId: login } = insider;
  const caller = selected.profile.user_id;
  const isIds = (ids: readonly (string | null | undefined)[]) =>
    ids.filter((id) => typeof id === 'string');
  const [members, people, secondPerson] = await Promise.all([
    readMembers(isIds([insider.memberId, insider.relatedToId]), holder),
    resolveUserNames(isIds([login, end?.proposedBy, end?.agreedBy])),
    switchForOwn(askedBy(insider) === caller, 'loan_insiders', holder),
  ]);
  const nameOf = (id: string) => members.get(id)?.displayName ?? `Member ${shortId(id)}`;
  const person = (id: string) => people.get(id) ?? shortId(id);
  const name = nameOf(insider.memberId);
  const why = reasonLabel(
    insider,
    insider.relatedToId === null ? null : nameOf(insider.relatedToId),
  );
  const decision = insiderActs(insider, caller, holder, secondPerson);
  const ending = endActs(insider, caller, holder, secondPerson);
  const contextOrganisationId = selected.context.organization.id;
  return (
    <>
      <RecordHero
        back={{ href: INSIDERS_PATH, label: 'Back to insiders' }}
        avatar={{ kind: 'icon', icon: <BadgeOutlined /> }}
        eyebrow="Loans · Insiders"
        title={name}
        subtitle={why}
        status={<StatusChip value={insider.status} />}
        actions={
          decision.acts.length > 0 ? (
            <ProposalDecision
              id={insider.id}
              subject={name}
              acts={decision.acts}
              words={words(login !== null)}
              actions={{
                approve: approveInsider,
                reject: rejectInsider,
                withdraw: withdrawInsider,
              }}
              contextOrganisationId={contextOrganisationId}
            />
          ) : ending.acts.length > 0 ? (
            <InsiderEndActions
              id={insider.id}
              subject={name}
              acts={ending.acts}
              endsOn={end === null ? null : formatBusinessDate(end.endsOn, 'long')}
              contextOrganisationId={contextOrganisationId}
            />
          ) : undefined
        }
        note={decision.note ?? ending.note}
      />
      <PageStack>
        <DecisionDetails
          decision={insider}
          id={insider.id}
          idLabel="Entry ID"
          items={[
            { label: 'Member number', value: members.get(insider.memberId)?.memberNumber ?? '—' },
            { label: 'Why', value: why },
            { label: 'Staff login', value: login === null ? 'None' : person(login) },
            { label: 'Since', value: formatBusinessDate(insider.effectiveFrom, 'short') },
            { label: 'End', value: endLabel(end) ?? 'None' },
            ...(end === null ? [] : [{ label: 'End asked by', value: person(end.proposedBy) }]),
            ...(end?.agreedBy == null
              ? []
              : [{ label: 'End approved by', value: person(end.agreedBy) }]),
          ]}
        />
      </PageStack>
    </>
  );
}
