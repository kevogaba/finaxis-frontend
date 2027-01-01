import type { Metadata } from 'next';
import RuleOutlined from '@mui/icons-material/RuleOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { formatBusinessDate } from '@/lib/format';
import { switchForOwn } from '@/modules/administration/settings/settings-service';
import { DecisionDetails } from '@/modules/lending/components/decision-details';
import { ProposalDecision } from '@/modules/lending/components/proposal-decision';
import {
  approvePolicy,
  rejectPolicy,
  withdrawPolicy,
} from '@/modules/lending/policies/policy-actions';
import { StageTable } from '@/modules/lending/policies/components/stage-table';
import { TryLoanForm } from '@/modules/lending/policies/components/try-loan-form';
import {
  nextPolicyPath,
  POLICIES_PATH,
  policyActs,
  proposesPolicies,
  ROUTES_KEEP,
  triedLoanOf,
  viewsPolicies,
} from '@/modules/lending/policies/policy-rules';
import {
  getCurrentPolicies,
  getPolicy,
  getPolicyRoute,
} from '@/modules/lending/policies/policy-service';
import { formatMoney } from '@/modules/lending/products/loan-product-rules';
import { withoutComparison } from '@/modules/payments/proposal-acts';

export const metadata: Metadata = { title: 'Loan approval rules' };

const WORDS = {
  approve: {
    title: 'Approve these rules?',
    description: `They take effect from their start date, for every product that names them. ${ROUTES_KEEP}`,
    success: 'Approval rules approved',
  },
  reject: {
    title: 'Reject these rules?',
    description: 'They are closed without taking effect. The reason is kept on the record.',
    success: 'Approval rules rejected',
  },
  withdraw: {
    title: 'Withdraw this proposal?',
    description: 'It is closed without taking effect. You can propose rules again.',
    success: 'Proposal withdrawn',
  },
};

interface PolicyPageProps {
  params: Promise<{ policyId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** One version of the approval rules: its stages, a loan to try on them, and its decision. */
export default async function PolicyPage({ params, searchParams }: PolicyPageProps) {
  const [{ policyId }, search] = await Promise.all([params, searchParams]);
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  const read = viewsPolicies(holder) ? await load(getPolicy(policyId)) : null;
  if (!read?.ok) {
    return (
      <RecordProblemPage
        eyebrow="Loans · Approval rules"
        title="Approval rules"
        problem={read?.problem ?? null}
      />
    );
  }
  const policy = read.value;
  const { currencyCode, stages } = policy;
  const userId = selected.profile.user_id;
  const isPending = policy.status === 'PENDING';
  const query = toSearchParams(search);
  const tried = triedLoanOf(query, currencyCode);
  const [current, secondPerson, route] = await Promise.all([
    isPending || policy.status === 'APPROVED'
      ? load(getCurrentPolicies(policy.code, holder))
      : null,
    switchForOwn(isPending && policy.proposedBy === userId, 'loan_policies', holder),
    tried === null ? null : load(getPolicyRoute(policy.id, tried)),
  ]);
  const approved = isPending && current?.ok ? current.value.approved : null;
  const inForce = isPending && current?.ok ? current.value.inForce : null;
  // An approved version that starts later leaves the one before it in force until then.
  const stillInForce = inForce?.id === approved?.id ? null : inForce;
  const unread = isPending && current !== null && !current.ok ? current.problem : null;
  const decision = policyActs(policy, userId, holder, secondPerson);
  const { acts, note } = unread === null ? decision : withoutComparison(decision);
  const waiting = policy.status === 'APPROVED' && current?.ok ? current.value.pending : null;
  const proposes =
    policy.status === 'APPROVED' &&
    current?.ok === true &&
    waiting === null &&
    proposesPolicies(holder);
  const from = formatBusinessDate(policy.effectiveFrom, 'short');
  const to = policy.effectiveTo === null ? null : formatBusinessDate(policy.effectiveTo, 'short');
  const title = `${policy.name}, version ${policy.versionNumber}`;
  return (
    <>
      <RecordHero
        back={{ href: POLICIES_PATH, label: 'Back to approval rules' }}
        avatar={{ kind: 'icon', icon: <RuleOutlined /> }}
        eyebrow={`Loans · Approval rules ${policy.code}`}
        title={title}
        subtitle={to === null ? `From ${from}` : `${from} to ${to}`}
        status={<StatusChip value={policy.status} />}
        actions={
          acts.length > 0 || proposes ? (
            <ProposalDecision
              id={policy.id}
              subject={title}
              acts={acts}
              words={WORDS}
              actions={{ approve: approvePolicy, reject: rejectPolicy, withdraw: withdrawPolicy }}
              propose={
                proposes
                  ? { label: 'Propose a new version', href: nextPolicyPath(policy.id) }
                  : undefined
              }
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
        note={
          waiting !== null && proposesPolicies(holder)
            ? `Version ${waiting.versionNumber} is waiting for approval. It must be decided or withdrawn before you can propose another.`
            : note
        }
      />
      <PageStack>
        <SectionCard
          title={approved === null ? 'Stages, in order' : 'Stages proposed'}
          description="A loan goes through each stage that its amount and its kind call for."
        >
          <StageTable label="Stages" stages={stages} currencyCode={currencyCode} />
        </SectionCard>
        {approved !== null && (
          <SectionCard
            title="Stages approved now"
            description={`Version ${approved.versionNumber}, ${
              stillInForce === null
                ? ''
                : `from ${formatBusinessDate(approved.effectiveFrom, 'short')}, `
            }which these rules take over from. ${ROUTES_KEEP}`}
          >
            <StageTable
              label="Stages approved now"
              stages={approved.stages}
              currencyCode={currencyCode}
            />
          </SectionCard>
        )}
        {stillInForce !== null && (
          <SectionCard
            title="Stages in force today"
            description={`Version ${stillInForce.versionNumber}, until the approved one starts.`}
          >
            <StageTable
              label="Stages in force today"
              stages={stillInForce.stages}
              currencyCode={currencyCode}
            />
          </SectionCard>
        )}
        {unread !== null && (
          <SectionCard title="Stages approved now">
            <ErrorState problem={unread} />
          </SectionCard>
        )}
        <ListNavigationProvider>
          <SectionCard
            title="Try a loan"
            description="See which stages a loan would go through. Nothing is saved."
          >
            <TryLoanForm
              // The form starts again from the address, such as after Back.
              key={query.toString()}
              currencyCode={currencyCode}
              defaults={{ amount: query.get('amount') ?? '', kinds: tried?.kinds ?? [] }}
            />
            {route !== null && !route.ok && <ErrorState problem={route.problem} />}
            {route?.ok && tried !== null && (
              <StageTable
                label={`Stages of a loan of ${formatMoney(tried.amount, currencyCode)}`}
                stages={route.value}
                currencyCode={currencyCode}
              />
            )}
          </SectionCard>
        </ListNavigationProvider>
        <DecisionDetails
          decision={policy}
          id={policy.id}
          idLabel="Version ID"
          items={[
            { label: 'In force from', value: from },
            { label: 'In force to', value: to ?? 'Open' },
          ]}
        />
      </PageStack>
    </>
  );
}
