import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { PageStack } from '@/components/data-display/page-stack';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { PageFailure } from '@/modules/accounting/posting-rules/components/page-failure';
import { ShapeProblems } from '@/modules/accounting/posting-rules/components/shape-problems';
import { SubmitVersionForm } from '@/modules/accounting/posting-rules/components/submit-version-form';
import { legShapeProblems } from '@/modules/accounting/posting-rules/leg-shape';
import {
  isPostingRuleNotFound,
  versionActions,
} from '@/modules/accounting/posting-rules/posting-rule-rules';
import {
  approvedMappingSets,
  getPostingRule,
  getRuleVersion,
  listRuleVersions,
  ruleAccounts,
  ruleFunctionalCurrency,
} from '@/modules/accounting/posting-rules/posting-rule-service';
import { factPrompts } from '@/modules/accounting/posting-rules/sample-facts';
import { startDateProblem } from '@/modules/accounting/posting-rules/version-window';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';

export const metadata: Metadata = { title: 'Submit rule version' };

interface SubmitVersionPageProps {
  params: Promise<{ ruleId: string; versionId: string }>;
}

/** Submit a draft with one sample amount for each amount its legs use. */
export default async function SubmitRuleVersionPage({ params }: SubmitVersionPageProps) {
  const { ruleId, versionId } = await params;
  if (!UUID_PATTERN.test(ruleId) || !UUID_PATTERN.test(versionId)) notFound();
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  if (!versionActions(holder, 'DRAFT').includes('submit')) {
    return <PageFailure title="Submit version" />;
  }

  const [rule, read, versions, date] = await Promise.all([
    load(getPostingRule(ruleId)),
    load(getRuleVersion(versionId)),
    load(listRuleVersions(ruleId, { cursor: null, size: 100 })),
    load(getBusinessDate()),
  ]);
  for (const result of [rule, read]) {
    if (result.ok) continue;
    if (isPostingRuleNotFound(result.problem.code)) notFound();
    return <PageFailure title="Submit version" problem={result.problem} />;
  }
  if (!rule.ok || !read.ok || read.value.ruleId !== ruleId) notFound();
  const version = read.value;
  const record = `/accounting/posting-rules/${ruleId}/versions/${versionId}`;
  if (version.status !== 'DRAFT') redirect(record);

  const usesRoles = version.legs.some((leg) => leg.accountRole !== null);
  const [accounts, functionalCurrency, mappingSets] = await Promise.all([
    ruleAccounts(version.legs.flatMap((leg) => (leg.accountId === null ? [] : [leg.accountId]))),
    ruleFunctionalCurrency(holder),
    usesRoles ? approvedMappingSets() : null,
  ]);
  const problems = legShapeProblems(version.legs);
  const dateProblem = startDateProblem(
    version,
    versions.ok ? versions.value.items : [],
    date.ok ? date.value.date : null,
  );

  return (
    <>
      <PageHeader
        eyebrow="Accounting · Posting rules"
        title={`Submit version ${String(version.number)}`}
        description={`Of ${rule.value.code}. Enter a sample for each amount the legs use: debits and credits must be equal for it to be accepted. The samples aren't kept, so the approver doesn't see them.`}
      />
      <PageStack>
        <ShapeProblems problems={problems} />
        {!versions.ok && (
          <Alert severity="warning">
            We couldn&apos;t check the first day against this rule&apos;s other versions. Reload the
            page to check it.
          </Alert>
        )}
        {dateProblem && <Alert severity="warning">{dateProblem} Edit the draft first.</Alert>}
        {problems.length > 0 ? (
          <Box>
            <Button component={NextLink} href={`${record}/edit`} variant="contained">
              Edit the draft
            </Button>
          </Box>
        ) : (
          <Paper>
            <SubmitVersionForm
              version={{ id: version.id, ruleId, rowVersion: version.rowVersion }}
              prompts={factPrompts(
                version.legs,
                accounts,
                rule.value.currencyCode ?? functionalCurrency,
              )}
              functionalCurrency={functionalCurrency}
              usesRoles={usesRoles}
              mappingSets={mappingSets}
              cancelHref={record}
              contextOrganisationId={resolved?.context.organization.id}
            />
          </Paper>
        )}
      </PageStack>
    </>
  );
}
