import 'server-only';
import { redirect } from 'next/navigation';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { lastPageIfPastEnd } from '@/lib/api/paging';
import { hrefWith, toSearchParams } from '@/lib/api/query-string';
import type { PageMetadata } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { readPeople } from '@/modules/members/changes/change-people';
import { readMembers } from '@/modules/members/data-requests/request-service';
import { SHARE_ACCOUNT_VIEW, viewsShareAccounts } from '../shares-permissions';
import type { ShareRequest } from './request-contract';
import { parseShareRequestQuery, type ShareRequestQuery } from './request-query';

export interface RequestListProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** What the three lists read alike: a page of requests, and the names the platform leaves out.
 * `null` where the reader may see none, which the layout says. */
export async function readRequestList<Request extends ShareRequest>(
  { searchParams }: RequestListProps,
  path: string,
  list: (query: ShareRequestQuery) => Promise<{ items: Request[]; page: PageMetadata }>,
  memberIds: (request: Request) => string[],
) {
  const params = toSearchParams(await searchParams);
  const query = parseShareRequestQuery(params);
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const holder = permissionHolder(selected.profile);
  if (!viewsShareAccounts(holder)) return null;
  const [read, timeZone] = await Promise.all([load(list(query)), getOrganisationTimeZone()]);
  if (read.ok) {
    const last = lastPageIfPastEnd(read.value.page);
    if (last !== null) {
      redirect(hrefWith(path, params, { page: last === 0 ? null : String(last) }));
    }
  }
  const items = read.ok ? read.value.items : [];
  const [person, members] = await Promise.all([
    readPeople(
      items.map(({ askedBy }) => askedBy),
      selected.profile,
    ),
    readMembers(items.flatMap(memberIds), holder),
  ]);
  return {
    items,
    holder,
    member: (id: string) => members.get(id)?.displayName ?? `Member ${shortId(id)}`,
    shared: {
      page: read.ok
        ? ({ ok: true, page: read.value.page } as const)
        : ({ ok: false, problem: read.problem } as const),
      status: query.status,
      scoped: !canTenantWide(holder, SHARE_ACCOUNT_VIEW),
      person,
      timeZone,
    },
  };
}
