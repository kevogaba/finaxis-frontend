import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import LogoutOutlined from '@mui/icons-material/LogoutOutlined';
import Link from '@mui/material/Link';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { getBranchIndex, getOrganisationTimeZone } from '@/lib/api/lookups';
import { toQueryString } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, formatInstant, shortId } from '@/lib/format';
import { accountPath, memberDepositsPath } from '@/modules/deposits/accounts/deposit-account-rules';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { familyOfSlug } from '@/modules/deposits/families';
import { OffsetActions } from '@/modules/deposits/leaving/components/offset-actions';
import { offsetActs, OFFSET_LABELS, OFFSETS_PATH } from '@/modules/deposits/leaving/leaving-rules';
import { getOffset } from '@/modules/deposits/leaving/leaving-service';
import { formatMoney } from '@/modules/deposits/products/deposit-product-rules';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';

/** Never whose loan it is: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Loan offset' };

const EYEBROW = 'Deposits and savings · Loan offset';

/** One request to pay a member's loan from their deposits or savings. */
export default async function DepositOffsetPage({
  params,
}: {
  params: Promise<{ family: string; offsetId: string }>;
}) {
  const { family: slug, offsetId } = await params;
  const family = familyOfSlug(slug);
  if (family === null || !UUID_PATTERN.test(offsetId)) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const { profile, context } = selected;
  const holder = permissionHolder(profile);
  const read = await load(getOffset(family, offsetId));
  if (!read.ok) {
    return <DepositProblemPage eyebrow={EYEBROW} title="Loan offset" problem={read.problem} />;
  }
  const offset = read.value;
  const { memberId, branchId, accountId, accountNumber, decidedAt, decidedBy, askedBy } = offset;
  const [timeZone, branches, members, person] = await Promise.all([
    getOrganisationTimeZone(),
    getBranchIndex(),
    readMembers([memberId], holder),
    readPeople([askedBy, decidedBy], profile),
  ]);
  const member = members.get(memberId)?.displayName ?? `Member ${shortId(memberId)}`;
  const { acts, note } = offsetActs(family, offset, holder, profile.user_id);
  const money = (amount: string) => formatMoney(amount, offset.currencyCode);
  const at = (instant: string) => {
    const { date, time } = formatInstant(instant, timeZone);
    return `${date} · ${time}`;
  };
  const parts = [
    { label: 'Paid off the loan', amount: offset.principal },
    { label: 'Paid off its interest', amount: offset.interest },
    { label: 'Paid off its charges', amount: offset.fees },
  ].flatMap(({ label, amount }) => (amount === null ? [] : [{ label, value: money(amount) }]));
  return (
    <>
      <RecordHero
        back={{
          href: `${OFFSETS_PATH}${toQueryString({ family: slug })}`,
          label: 'Back to loan offsets',
        }}
        avatar={{ kind: 'icon', icon: <LogoutOutlined /> }}
        eyebrow={EYEBROW}
        title={money(offset.amount)}
        subtitle={`${member} · ${accountNumber}`}
        status={<StatusChip value={offset.status} label={OFFSET_LABELS[offset.status]} />}
        actions={
          acts.length > 0 && (
            <OffsetActions
              family={family}
              offsetId={offsetId}
              accountNumber={accountNumber}
              acts={acts}
              contextOrganisationId={context.organization.id}
            />
          )
        }
        note={note}
      />
      <PageStack>
        <SectionCard title="Request">
          <DescriptionList
            items={[
              {
                label: 'Member',
                value: (
                  <Link component={NextLink} href={memberDepositsPath(memberId)}>
                    {member}
                  </Link>
                ),
              },
              {
                label: 'Account',
                value: (
                  <Link component={NextLink} href={accountPath(family, accountId)}>
                    {accountNumber}
                  </Link>
                ),
              },
              { label: 'Loan', value: offset.loan },
              {
                label: 'Branch',
                value: branches.get(branchId)?.name ?? `Branch ${shortId(branchId)}`,
              },
              ...parts,
              {
                label: 'Member told on',
                value: formatBusinessDate(offset.noticeGivenOn, 'short'),
              },
              { label: 'Why', value: offset.reason ?? 'Erased at the member’s request' },
              { label: 'Asked by', value: `${person(askedBy)} · ${at(offset.askedAt)}` },
              ...(decidedAt === null
                ? []
                : [
                    {
                      label: offset.status === 'WITHDRAWN' ? 'Taken back by' : 'Decided by',
                      value: `${decidedBy === null ? 'Not recorded' : person(decidedBy)} · ${at(decidedAt)}${offset.selfApproved ? ' · approved their own request' : ''}`,
                    },
                  ]),
              ...(offset.decisionReason === null
                ? []
                : [{ label: 'Reason for rejecting', value: offset.decisionReason }]),
              { label: 'Request ID', value: <CopyIdButton value={offsetId} label="Request ID" /> },
            ]}
          />
        </SectionCard>
      </PageStack>
    </>
  );
}
