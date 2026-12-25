import type { Metadata } from 'next';
import type { ToolbarField } from '@/components/data-display/list-toolbar';
import { humanizeEnum } from '@/components/data-display/status-chip';
import { PageHeader } from '@/components/shell/page-header';
import { toSearchParams } from '@/lib/api/query-string';
import { membersWorkspace } from '@/modules/members/members-module';
import { MemberList } from '@/modules/members/register/components/member-list';
import { REGISTER_STATUSES } from '@/modules/members/register/member-contract';
import { parseRegisterQuery } from '@/modules/members/register/member-query';
import { MEMBERS } from '@/modules/members/register/member-rules';

export const metadata: Metadata = { title: 'Members register' };

const STATUS_FILTER: ToolbarField = {
  kind: 'select',
  name: 'status',
  label: 'Status',
  // The list always has one status, and Active is the one an address without it shows.
  allLabel: humanizeEnum('ACTIVE'),
  options: REGISTER_STATUSES.filter((status) => status !== 'ACTIVE').map((status) => ({
    value: status,
    label: humanizeEnum(status),
  })),
};

interface RegisterPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** The society's admitted members, one status at a time (Active first). The layout holds the gate. */
export default async function RegisterPage({ searchParams }: RegisterPageProps) {
  const params = toSearchParams(await searchParams);
  const query = parseRegisterQuery(params);
  return (
    <>
      <PageHeader
        eyebrow={membersWorkspace.name}
        title="Register"
        description="The society's admitted members. Applications are not listed here until a member is admitted."
      />
      <MemberList
        path="/members"
        params={params}
        query={query}
        noun={MEMBERS}
        filters={[STATUS_FILTER]}
        filtered={query.status !== 'ACTIVE'}
        empty={{
          title: 'No members',
          description: 'No active member yet.',
          scoped: 'No active member in the branches you can view.',
        }}
      />
    </>
  );
}
