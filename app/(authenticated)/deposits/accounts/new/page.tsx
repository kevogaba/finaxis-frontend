import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { UUID_PATTERN } from '@/lib/api/wire';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { FindSaverForm } from '@/modules/deposits/accounts/components/find-saver-form';
import { OpenAccountForm } from '@/modules/deposits/accounts/components/open-account-form';
import {
  memberDepositsPath,
  opensAccounts,
  opensFor,
} from '@/modules/deposits/accounts/deposit-account-rules';
import { openingOptions } from '@/modules/deposits/accounts/opening-service';
import { accountFamilies } from '@/modules/deposits/deposits-permissions';
import { familyInfo } from '@/modules/deposits/families';
import { depositsToday } from '@/modules/deposits/products/deposit-product-service';
import { getMember } from '@/modules/members/record/member-record-service';
import { readBylaws } from '@/modules/shares/accounts/share-account-service';

/** Never whose account: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Open an account' };

interface OpenAccountPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Opening an account: for whom, then what. */
export default async function OpenAccountPage({ searchParams }: OpenAccountPageProps) {
  const memberId = toSearchParams(await searchParams).get('member') ?? '';
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null; // the shell sends them to choose an organisation
  const holder = permissionHolder(selected.profile);
  const page = (children: ReactNode, description?: string) => (
    <>
      <PageHeader
        eyebrow="Deposits and savings"
        title="Open an account"
        description={description}
      />
      {children}
    </>
  );
  if (!opensAccounts(holder)) {
    return page(
      <Paper>
        <ForbiddenState />
      </Paper>,
    );
  }
  const contextOrganisationId = selected.context.organization.id;
  if (!UUID_PATTERN.test(memberId)) {
    return page(
      <SectionCard title="Whose account is it?">
        <FindSaverForm
          cancelHref={familyInfo(accountFamilies(holder)[0] ?? 'savings').accountsPath}
          contextOrganisationId={contextOrganisationId}
        />
      </SectionCard>,
    );
  }
  const read = await load(getMember(memberId));
  if (!read.ok) {
    return page(
      <Paper>
        <ErrorState problem={read.problem} />
      </Paper>,
    );
  }
  const member = read.value;
  const description = [member.displayName, member.memberNumber].filter(Boolean).join(' · ');
  const say = (title: string, text: string) =>
    page(
      <Paper>
        <EmptyState title={title} description={text} />
      </Paper>,
      description,
    );
  if (member.status !== 'ACTIVE') {
    return say(
      'No account can be opened for this member',
      'Only an active member can have a new account.',
    );
  }
  const families = opensFor(holder, member);
  if (families.length === 0) {
    return say(
      'You can’t open this member’s accounts',
      'An account opens in the member’s home branch, where you don’t have the permission to open accounts.',
    );
  }
  const [{ options, note }, today, bylaws, branches] = await Promise.all([
    openingOptions(families, memberId, holder),
    depositsToday(holder),
    families.includes('bosa') ? readBylaws(holder) : null,
    resolveBranchNames([member.homeBranchId], selected.profile),
  ]);
  if (options.length === 0) {
    return say(
      'Nothing to open',
      note ?? 'No product with rules in force is left to open for this member.',
    );
  }
  return page(
    <SectionCard title="The account">
      <OpenAccountForm
        // The form keeps what was typed for one member only.
        key={memberId}
        memberId={memberId}
        options={options}
        productNote={note}
        branchName={branches.get(member.homeBranchId) ?? `Branch ${shortId(member.homeBranchId)}`}
        today={today}
        least={bylaws?.minimumMonthlyDeposit ?? null}
        cancelHref={memberDepositsPath(memberId)}
        contextOrganisationId={contextOrganisationId}
      />
    </SectionCard>,
    description,
  );
}
