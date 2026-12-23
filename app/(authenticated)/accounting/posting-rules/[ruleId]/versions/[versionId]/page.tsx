import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import RuleOutlined from '@mui/icons-material/RuleOutlined';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate } from '@/lib/format';
import { holdsAccountingCode } from '@/modules/accounting/accounting-permissions';
import { roleLabel } from '@/modules/accounting/mapping-sets/account-roles';
import { LegsTable } from '@/modules/accounting/posting-rules/components/legs-table';
import { PageFailure } from '@/modules/accounting/posting-rules/components/page-failure';
import { ShapeProblems } from '@/modules/accounting/posting-rules/components/shape-problems';
import { VersionActions } from '@/modules/accounting/posting-rules/components/version-actions';
import { VersionStatusChip } from '@/modules/accounting/posting-rules/components/version-status-chip';
import { legShapeProblems } from '@/modules/accounting/posting-rules/leg-shape';
import type {
  RuleVersion,
  VersionSummary,
} from '@/modules/accounting/posting-rules/posting-rule-contract';
import {
  canReadPostingRules,
  canWriteVersions,
  isInProgress,
  isPostingRuleNotFound,
  versionActions,
} from '@/modules/accounting/posting-rules/posting-rule-rules';
import {
  getPostingRule,
  getRuleVersion,
  listRuleVersions,
  ruleAccounts,
} from '@/modules/accounting/posting-rules/posting-rule-service';
import {
  startDateProblem,
  windowLabel,
  windowState,
} from '@/modules/accounting/posting-rules/version-window';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';

export const metadata: Metadata = { title: 'Rule version' };

interface RuleVersionPageProps {
  params: Promise<{ ruleId: string; versionId: string }>;
}

const day = (wire: string) => formatBusinessDate(wire, 'short');

/** What the status and the dates mean together, in one sentence. */
function statusNote(version: VersionSummary, businessDate: string | null): string | null {
  switch (version.status) {
    case 'DRAFT':
      return 'This version answers nothing until someone else approves it.';
    case 'PENDING_APPROVAL':
      return "This version is waiting for approval. It can't be changed unless an approver returns it.";
    case 'ACTIVE':
      return windowState(version, businessDate) === 'future'
        ? `This version is approved and takes over on ${day(version.effectiveFrom)}. It can't be changed or called off: to correct it, start a new version.`
        : "This version is approved and can't be changed. To correct it, start a new version.";
    case 'SUPERSEDED':
      return windowState(version, businessDate) === 'current'
        ? `A newer version is approved and takes over on the next day. This one still answers until ${day(version.effectiveTo ?? version.effectiveFrom)}.`
        : 'A newer version took over from this one. It still answers for its own days.';
    case 'RETIRED':
      return windowState(version, businessDate) === 'past'
        ? 'This version is retired. It still answers for its own days, and for nothing after them.'
        : `This version is retired but still answers until ${day(version.effectiveTo ?? version.effectiveFrom)}.`;
    default:
      return null;
  }
}

/** What an approval does to the rule's dates. */
function approvalEffect(version: RuleVersion, others: readonly VersionSummary[]): string {
  const start = day(version.effectiveFrom);
  const head = others.find((other) => other.status === 'ACTIVE' && other.effectiveTo === null);
  const takesOver = head
    ? `It takes over from version ${String(head.number)} on ${start}, and version ${String(head.number)} ends the day before.`
    : `It answers the event from ${start}.`;
  return `${takesOver} After this it can't be changed or called off, even before it starts. Check its legs first.`;
}

export default async function RuleVersionPage({ params }: RuleVersionPageProps) {
  const { ruleId, versionId } = await params;
  if (!UUID_PATTERN.test(ruleId) || !UUID_PATTERN.test(versionId)) notFound();
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  if (!canReadPostingRules(holder)) return <PageFailure title="Rule version" />;

  const [rule, read, versions, date] = await Promise.all([
    load(getPostingRule(ruleId)),
    load(getRuleVersion(versionId)),
    load(listRuleVersions(ruleId, { cursor: null, size: 100 })),
    load(getBusinessDate()),
  ]);
  for (const result of [rule, read]) {
    if (result.ok) continue;
    if (isPostingRuleNotFound(result.problem.code)) notFound();
    return <PageFailure title="Rule version" problem={result.problem} />;
  }
  if (!rule.ok || !read.ok || read.value.ruleId !== ruleId) notFound();

  const version = read.value;
  // Without the other versions an approver can't be told what the approval replaces.
  const actions = versionActions(holder, version.status).filter(
    (action) => versions.ok || action !== 'approve',
  );
  const others = versions.ok ? versions.value.items : [];
  const businessDate = date.ok ? date.value.date : null;
  const readsChart = holdsAccountingCode(holder, 'gl_account.view');
  const accounts = readsChart
    ? await ruleAccounts(
        version.legs.flatMap((leg) => (leg.accountId === null ? [] : [leg.accountId])),
      )
    : new Map<string, never>();
  const roles = [
    ...new Set(version.legs.flatMap((leg) => (leg.accountRole === null ? [] : [leg.accountRole]))),
  ];
  const dateProblem = startDateProblem(version, others, businessDate);
  const approvalWarnings = [
    ...(dateProblem ? [`${dateProblem} Return it to its author.`] : []),
    ...(roles.length > 0
      ? [
          `It uses account roles: ${roles.map(roleLabel).join(', ')}. The platform doesn't check that an approved mapping set has an account for each. Without one, postings are refused.`,
        ]
      : []),
  ];
  const start = fromWireDate(version.effectiveFrom);
  const today = businessDate === null ? start : fromWireDate(businessDate);
  const note = statusNote(version, businessDate);
  const mayStartNext =
    canWriteVersions(holder) &&
    versions.ok &&
    !isInProgress(version.status) &&
    !others.some((other) => isInProgress(other.status));
  const base = `/accounting/posting-rules/${ruleId}`;

  return (
    <>
      <RecordHero
        back={{ href: base, label: `Back to ${rule.value.code}` }}
        avatar={{ kind: 'icon', icon: <RuleOutlined /> }}
        eyebrow="Accounting · Posting rule version"
        title={`Version ${String(version.number)}`}
        subtitle={`${rule.value.name} · ${windowLabel(version, businessDate)}`}
        status={<VersionStatusChip status={version.status} />}
        actions={
          <VersionActions
            version={{
              id: version.id,
              ruleId,
              number: version.number,
              rowVersion: version.rowVersion,
            }}
            actions={actions}
            approvalEffect={approvalEffect(version, others)}
            approvalWarnings={approvalWarnings}
            earliestLastDay={start > today ? start : today}
            copyHref={mayStartNext ? `${base}/versions/new?from=${version.id}` : undefined}
            previewHref={`${base}/versions/${version.id}/preview`}
            contextOrganisationId={resolved?.context.organization.id}
          />
        }
      />
      <Box sx={{ display: 'grid', gap: 3, mt: 3 }}>
        {!versions.ok && (
          <Paper>
            <Typography sx={{ px: 4, pt: 4 }}>
              We couldn&apos;t read this rule&apos;s other versions
              {version.status === 'PENDING_APPROVAL' &&
                ", so it can't be approved here until they load"}
              .
            </Typography>
            <ErrorState problem={versions.problem} />
          </Paper>
        )}
        {note && <Alert severity="info">{note}</Alert>}
        {version.statusReason && version.status !== 'SUPERSEDED' && (
          <Alert severity={version.status === 'DRAFT' ? 'warning' : 'info'}>
            {version.status === 'DRAFT' ? 'Returned to draft' : 'Reason'}: {version.statusReason}
          </Alert>
        )}
        {version.status === 'DRAFT' && <ShapeProblems problems={legShapeProblems(version.legs)} />}
        <SectionCard
          title="Legs"
          description="Each leg debits or credits one account with an amount of the event."
        >
          <LegsTable legs={version.legs} accounts={accounts} linkAccounts={readsChart} />
        </SectionCard>
        <SectionCard title="Details">
          <DescriptionList
            items={[
              { label: 'Status', value: <VersionStatusChip status={version.status} /> },
              { label: 'In force', value: windowLabel(version, businessDate) },
              { label: 'First day', value: day(version.effectiveFrom) },
              {
                label: 'Last day',
                value: version.effectiveTo === null ? 'None set' : day(version.effectiveTo),
              },
              { label: 'Event code', value: rule.value.eventCode },
              { label: 'Description', value: version.description ?? '—' },
              {
                label: 'Version ID',
                value: <CopyIdButton value={version.id} label="Version ID" />,
              },
            ]}
          />
        </SectionCard>
      </Box>
    </>
  );
}
