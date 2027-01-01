import type { Metadata } from 'next';
import CardContent from '@mui/material/CardContent';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import MoneyOffOutlined from '@mui/icons-material/MoneyOffOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordProblem, RecordProblemPage } from '@/components/data-display/record-problem';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { switchForOwn } from '@/modules/administration/settings/settings-service';
import { DecisionDetails } from '@/modules/lending/components/decision-details';
import { ProposalDecision } from '@/modules/lending/components/proposal-decision';
import { loanPath, viewsLoans } from '@/modules/lending/loans/loan-rules';
import { getLoan } from '@/modules/lending/loans/loan-service';
import { formatMoney } from '@/modules/lending/products/loan-product-rules';
import {
  approveWaiver,
  rejectWaiver,
  withdrawWaiver,
} from '@/modules/lending/waivers/waiver-actions';
import {
  effectItems,
  isTooMuch,
  WAIVER_LABELS,
  waiverActs,
  waiversPath,
} from '@/modules/lending/waivers/waiver-rules';
import { getWaiver } from '@/modules/lending/waivers/waiver-service';
import { readMembers } from '@/modules/members/data-requests/request-service';

const EYEBROW = 'Loans · Waiver';
/** Never the loan's number or the member: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Waiver' };

const words = (amount: string) => ({
  approve: {
    title: 'Approve this waiver?',
    description: `${amount} is taken off what the member owes at once, and the institution gives that income up. It can’t be undone. You can only approve up to your own limit for waivers.`,
    success: 'Waiver approved',
  },
  reject: {
    title: 'Reject this waiver?',
    description: 'The member still owes it. The reason is kept with the loan.',
    success: 'Waiver rejected',
  },
  withdraw: {
    title: 'Withdraw this waiver?',
    description: 'The member still owes it. You can ask again.',
    success: 'Waiver withdrawn',
  },
});

interface WaiverPageProps {
  params: Promise<{ waiverId: string }>;
}

/** One request not to collect part of a loan: why, what it leaves, and its decision. */
export default async function WaiverPage({ params }: WaiverPageProps) {
  const { waiverId } = await params;
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const read = viewsLoans(holder) ? await load(getWaiver(waiverId)) : null;
  if (!read?.ok) {
    return <RecordProblemPage eyebrow={EYEBROW} title="Waiver" problem={read?.problem ?? null} />;
  }
  const waiver = read.value;
  const waits = waiver.status === 'PENDING';
  const caller = selected.profile.user_id;
  const [loan, members, branches, secondPerson] = await Promise.all([
    waits ? load(getLoan(waiver.loanId)) : null,
    readMembers([waiver.memberId], holder),
    resolveBranchNames([waiver.branchId], selected.profile),
    switchForOwn(waits && waiver.proposedBy === caller, 'loan_waivers', holder),
  ]);
  const branchName = branches.get(waiver.branchId) ?? `Branch ${shortId(waiver.branchId)}`;
  const member = members.get(waiver.memberId);
  const amount = formatMoney(waiver.amount, waiver.currencyCode);
  const found = waiverActs(waiver, caller, holder, secondPerson, {
    selectedBranchId: selected.context.branch?.id ?? null,
    branchName,
  });
  // Nobody approves what they can't compare with what is owed, or what the platform would refuse.
  const tooMuch = loan?.ok === true && isTooMuch(waiver, loan.value);
  const acts =
    loan?.ok === true && !tooMuch ? found.acts : found.acts.filter((act) => act !== 'approve');
  const title = `${WAIVER_LABELS[waiver.kind]}, ${amount}`;
  return (
    <>
      <RecordHero
        back={{ href: waiversPath(waiver.loanId), label: 'Back to the loan' }}
        avatar={{ kind: 'icon', icon: <MoneyOffOutlined /> }}
        eyebrow={EYEBROW}
        title={title}
        subtitle={[member?.displayName ?? `Member ${shortId(waiver.memberId)}`, branchName].join(
          ' · ',
        )}
        status={<StatusChip value={waiver.status} />}
        actions={
          acts.length > 0 ? (
            <ProposalDecision
              id={waiver.id}
              subject={title}
              acts={acts}
              words={words(amount)}
              actions={{
                approve: approveWaiver,
                reject: rejectWaiver,
                withdraw: withdrawWaiver,
              }}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={
          tooMuch && found.acts.length > 0
            ? 'Less is owed now than was asked for, so this can’t be approved. Ask again for less.'
            : found.note
        }
      />
      <PageStack>
        {loan?.ok === false && <RecordProblem subject="The loan" problem={loan.problem} />}
        {loan?.ok === true && (
          <SectionCard title="What it changes" description="From what is owed today.">
            <DescriptionList items={effectItems(waiver, loan.value)} />
          </SectionCard>
        )}
        <SectionCard title="Why">
          <CardContent>
            <Typography variant="body2">{waiver.reason}</Typography>
          </CardContent>
        </SectionCard>
        <DecisionDetails
          decision={waiver}
          id={waiver.id}
          idLabel="Waiver ID"
          items={[
            {
              label: 'Loan',
              value: (
                <Link component={NextLink} href={loanPath(waiver.loanId)}>
                  {waiver.loanNumber}
                </Link>
              ),
            },
            { label: 'Member number', value: member?.memberNumber ?? '—' },
          ]}
        />
      </PageStack>
    </>
  );
}
