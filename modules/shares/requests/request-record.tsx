import 'server-only';
import { notFound } from 'next/navigation';
import type { ReactElement } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { readPeople } from '@/modules/members/changes/change-people';
import { ShareAccountProblem } from '../accounts/components/share-account-problem';
import type { ShareRequest } from './request-contract';

/** What the three records read alike. `failure` is the page itself where there is nothing to show. */
export async function readRequest<Request extends ShareRequest>(
  id: string,
  title: string,
  get: (id: string) => Promise<Request>,
  /** People named on the page beside who asked and decided. */
  otherPeople: (request: Request) => readonly string[] = () => [],
) {
  if (!UUID_PATTERN.test(id)) notFound();
  const [read, selected, timeZone] = await Promise.all([
    load(get(id)),
    getCurrentContextProfile(),
    getOrganisationTimeZone(),
  ]);
  if (!read.ok) {
    if (read.problem.code === 'resource_not_found') notFound();
    const failure: ReactElement = (
      <>
        <PageHeader eyebrow="Shares · Request" title={title} />
        <ShareAccountProblem problem={read.problem} />
      </>
    );
    return { failure };
  }
  if (selected.kind !== 'resolved') return { failure: null };
  const request = read.value;
  const { profile, context } = selected;
  const holder = permissionHolder(profile);
  const [person, branches] = await Promise.all([
    readPeople([request.askedBy, request.decidedBy, ...otherPeople(request)], profile),
    resolveBranchNames([request.branchId], profile),
  ]);
  const branchName = branches.get(request.branchId) ?? `Branch ${shortId(request.branchId)}`;
  return {
    request,
    profile,
    holder,
    person,
    timeZone,
    branchName,
    contextOrganisationId: context.organization.id,
    caller: {
      userId: profile.user_id,
      holder,
      selectedBranchId: context.branch?.id ?? null,
      branchName,
    },
  };
}
