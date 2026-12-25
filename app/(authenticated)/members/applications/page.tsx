import type { Metadata } from 'next';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { HeaderActions } from '@/components/data-display/header-actions';
import type { ToolbarField } from '@/components/data-display/list-toolbar';
import { PageHeader } from '@/components/shell/page-header';
import { toSearchParams } from '@/lib/api/query-string';
import { APPLICATIONS_PATH, captureAccess } from '@/modules/members/applications/application-rules';
import { membersWorkspace } from '@/modules/members/members-module';
import { MemberList } from '@/modules/members/register/components/member-list';
import { parseDraftsQuery } from '@/modules/members/register/member-query';
import { DRAFTS } from '@/modules/members/register/member-rules';

export const metadata: Metadata = { title: 'Applications' };

const STARTED_BY: ToolbarField = {
  kind: 'select',
  name: 'captured_by_me',
  label: 'Started by',
  allLabel: 'Anyone',
  options: [{ value: 'true', label: 'Me' }],
};

interface ApplicationsPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Applications being filled in. The later stages get a tab each once the platform can submit one. */
export default async function ApplicationsPage({ searchParams }: ApplicationsPageProps) {
  const params = toSearchParams(await searchParams);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const captures = captureAccess(holder);
  const query = parseDraftsQuery(params, captures !== 'none');
  return (
    <>
      <PageHeader
        eyebrow={membersWorkspace.name}
        title="Applications"
        description="Applications to join the society that are still being filled in."
        actions={
          captures === 'open' ? (
            <HeaderActions
              subject="applications"
              primary={{
                id: 'start',
                label: 'Start application',
                href: `${APPLICATIONS_PATH}/new`,
              }}
            />
          ) : undefined
        }
      />
      <MemberList
        path={APPLICATIONS_PATH}
        params={params}
        query={query}
        noun={DRAFTS}
        filters={captures !== 'none' ? [STARTED_BY] : []}
        filtered={query.capturedByMe}
        empty={{
          title: 'No drafts',
          description: 'No application is being filled in.',
          scoped: 'No application is being filled in at the branches you can view.',
        }}
      />
    </>
  );
}
