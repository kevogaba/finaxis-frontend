import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import type { ToolbarField } from '@/components/data-display/list-toolbar';
import { MemberList } from '../../register/components/member-list';
import { parseApplicationsQuery } from '../../register/member-query';
import { captureAccess } from '../application-rules';
import { applicationsHref, type ApplicationStage } from '../stages';

const STARTED_BY: ToolbarField = {
  kind: 'select',
  name: 'captured_by_me',
  label: 'Started by',
  allLabel: 'Anyone',
  options: [{ value: 'true', label: 'Me' }],
};

/** One page of the applications of one stage. The platform lists those that wait for somebody the
 * longest waiting first, and the rest by name. */
export async function ApplicationList({
  stage,
  params,
}: {
  stage: ApplicationStage;
  params: URLSearchParams;
}) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const captures = captureAccess(holder) !== 'none';
  const query = parseApplicationsQuery(params, stage.status, captures);
  return (
    <MemberList
      path={applicationsHref(stage.status)}
      params={params}
      query={query}
      noun={stage.noun}
      filters={captures ? [STARTED_BY] : []}
      filtered={query.capturedByMe}
      since={stage.since}
      empty={{
        title: `No ${stage.noun.many}`,
        description: `${stage.empty}.`,
        scoped: `${stage.empty} at the branches you can view.`,
      }}
    />
  );
}
