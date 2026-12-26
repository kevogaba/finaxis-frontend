import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canAnywhere, canTenantWide, permissionHolder } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationCountry } from '@/lib/api/lookups';
import { toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { FindMember } from '@/modules/members/find/components/find-member';
import { MEMBER_VIEW } from '@/modules/members/members-permissions';
import { getMember } from '@/modules/members/record/member-record-service';
import { ShareAccountProblem } from '@/modules/shares/accounts/components/share-account-problem';
import { shareAccountPath } from '@/modules/shares/accounts/share-account-rules';
import { getShareAccount } from '@/modules/shares/accounts/share-account-service';
import { AskTransferForm } from '@/modules/shares/requests/components/ask-transfer-form';
import {
  askTransferPath,
  asksTransfers,
  isApplicant,
  receivesShares,
} from '@/modules/shares/requests/request-rules';

/** Never a member's name or number: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Transfer shares' };

interface AskTransferPageProps {
  params: Promise<{ accountId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** A transfer out of one account: who receives, then how much. */
export default async function AskTransferPage({ params, searchParams }: AskTransferPageProps) {
  const { accountId } = await params;
  if (!UUID_PATTERN.test(accountId)) notFound();
  const toMemberId = toSearchParams(await searchParams).get('to') ?? '';
  const [read, selected] = await Promise.all([
    load(getShareAccount(accountId)),
    getCurrentContextProfile(),
  ]);
  if (selected.kind !== 'resolved') return null; // the shell sends them to choose an organisation
  const page = (children: ReactNode, description?: string) => (
    <>
      <PageHeader eyebrow="Shares" title="Transfer shares" description={description} />
      {children}
    </>
  );
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    return page(<ShareAccountProblem problem={read.problem} />);
  }
  const account = read.value;
  const holder = permissionHolder(selected.profile);
  const description = `From account ${account.accountNumber} · ${account.productName}`;
  if (!asksTransfers(holder, account) || !canAnywhere(holder, MEMBER_VIEW)) {
    return page(
      <Paper>
        <ForbiddenState description="You can't ask for a transfer out of this account." />
      </Paper>,
      description,
    );
  }
  const contextOrganisationId = selected.context.organization.id;
  if (!UUID_PATTERN.test(toMemberId)) {
    return page(
      <FindMember
        contextOrganisationId={contextOrganisationId}
        scoped={!canTenantWide(holder, MEMBER_VIEW)}
        country={await getOrganisationCountry()}
        hrefBase={`${askTransferPath(accountId)}?to=`}
      />,
      `${description}. Find the member who receives the shares, then choose their name.`,
    );
  }
  const found = await load(getMember(toMemberId));
  if (!found.ok) {
    return page(
      <Paper>
        <ErrorState problem={found.problem} />
      </Paper>,
      description,
    );
  }
  const receiver = found.value;
  if (receiver.id === account.memberId || !receivesShares(receiver.status)) {
    return page(
      <Paper>
        <EmptyState
          title="Choose somebody else"
          description={
            receiver.id === account.memberId
              ? 'This account already belongs to that member.'
              : 'Only an active member, or an applicant, can receive shares.'
          }
          action={
            <Button component={NextLink} href={askTransferPath(accountId)} variant="outlined">
              Find another member
            </Button>
          }
        />
      </Paper>,
      description,
    );
  }
  return page(
    <PageStack>
      <SectionCard title="Who receives the shares">
        <DescriptionList
          items={[
            { label: 'Name', value: receiver.displayName },
            { label: 'Member number', value: receiver.memberNumber ?? 'Not issued' },
            { label: 'Branch', value: receiver.homeBranchName },
            { label: 'Status', value: <StatusChip value={receiver.status} /> },
          ]}
        />
      </SectionCard>
      <SectionCard title="Transfer">
        <AskTransferForm
          key={receiver.id}
          accountId={account.id}
          toMemberId={receiver.id}
          paid={account.paidAmount}
          currencyCode={account.currencyCode}
          waitsForAdmission={isApplicant(receiver.status)}
          cancelHref={shareAccountPath(account.id)}
          contextOrganisationId={contextOrganisationId}
        />
      </SectionCard>
    </PageStack>,
    description,
  );
}
