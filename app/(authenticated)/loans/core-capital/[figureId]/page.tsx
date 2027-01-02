import type { Metadata } from 'next';
import AccountBalanceOutlined from '@mui/icons-material/AccountBalanceOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { StatusChip } from '@/components/data-display/status-chip';
import { load } from '@/lib/api/load';
import { formatBusinessDate } from '@/lib/format';
import { switchForOwn } from '@/modules/administration/settings/settings-service';
import {
  approveCapital,
  rejectCapital,
  withdrawCapital,
} from '@/modules/lending/capital/capital-actions';
import { capitalActs, CAPITAL_PATH, viewsCapital } from '@/modules/lending/capital/capital-rules';
import { getCapital, getCurrentCapital } from '@/modules/lending/capital/capital-service';
import { DecisionDetails } from '@/modules/lending/components/decision-details';
import { ProposalDecision } from '@/modules/lending/components/proposal-decision';
import { formatMoney } from '@/modules/lending/products/loan-product-rules';

export const metadata: Metadata = { title: 'Core capital' };

const WORDS = {
  approve: {
    title: 'Approve this figure?',
    description:
      'Loan applications are checked against the approved figure of the latest date from now on. Loans already approved stay as they are.',
    success: 'Core capital approved',
  },
  reject: {
    title: 'Reject this figure?',
    description: 'It is never used. The reason is kept on the record.',
    success: 'Figure rejected',
  },
  withdraw: {
    title: 'Withdraw this figure?',
    description: 'It is never used. You can add another.',
    success: 'Figure withdrawn',
  },
};

interface CapitalPageProps {
  params: Promise<{ figureId: string }>;
}

/** One core capital figure, beside the one loans are checked against now, and its decision. */
export default async function CapitalPage({ params }: CapitalPageProps) {
  const { figureId } = await params;
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const read = viewsCapital(holder) ? await load(getCapital(figureId)) : null;
  if (!read?.ok) {
    return (
      <RecordProblemPage
        eyebrow="Loans · Core capital"
        title="Core capital"
        problem={read?.problem ?? null}
      />
    );
  }
  const figure = read.value;
  const isPending = figure.status === 'PENDING';
  const caller = selected.profile.user_id;
  const [secondPerson, current] = await Promise.all([
    switchForOwn(isPending && figure.proposedBy === caller, 'core_capital', holder),
    isPending ? load(getCurrentCapital()) : null,
  ]);
  const inUse = current?.ok ? current.value.inUse : null;
  const { acts, note } = capitalActs(figure, caller, holder, secondPerson);
  const asOf = formatBusinessDate(figure.asOf, 'long');
  return (
    <>
      <RecordHero
        back={{ href: CAPITAL_PATH, label: 'Back to core capital' }}
        avatar={{ kind: 'icon', icon: <AccountBalanceOutlined /> }}
        eyebrow="Loans · Core capital"
        title={formatMoney(figure.amount, figure.currencyCode)}
        subtitle={`As at ${asOf}`}
        status={<StatusChip value={figure.status} />}
        actions={
          acts.length > 0 ? (
            <ProposalDecision
              id={figure.id}
              subject={`the core capital of ${asOf}`}
              acts={acts}
              words={WORDS}
              actions={{
                approve: approveCapital,
                reject: rejectCapital,
                withdraw: withdrawCapital,
              }}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={note}
      />
      <PageStack>
        <DecisionDetails
          decision={figure}
          id={figure.id}
          idLabel="Figure ID"
          items={[
            { label: 'Where it comes from', value: figure.source },
            ...(isPending
              ? [
                  {
                    label: 'Used now',
                    value:
                      current?.ok === false
                        ? "It couldn't be read"
                        : inUse === null
                          ? 'None'
                          : `${formatMoney(inUse.amount, inUse.currencyCode)}, as at ${formatBusinessDate(inUse.asOf, 'short')}`,
                  },
                ]
              : []),
          ]}
        />
      </PageStack>
    </>
  );
}
