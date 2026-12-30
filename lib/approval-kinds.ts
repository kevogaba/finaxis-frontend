import { decidesAt } from '@/auth/decides-at';
import type { PermissionHolder } from '@/auth/permissions';
import { parsePaging } from '@/lib/api/paging';
import { toQueryString } from '@/lib/api/query-string';
import { uuidSchema } from '@/lib/api/wire';

/** One kind of request on a module's approvals page. */
export interface ApprovalKind<W> {
  label: string;
  /** What decides it, with its views. */
  code: string;
  /** Decided only by who holds the code in the whole institution. */
  tenantWide?: true;
  /** The page it is decided on. */
  href: (approval: W) => string | null;
}

/** What a holder may decide of a module's kinds, and where, the same for every module that has one
 * list of its approvals. */
export function approvalKinds<K extends string, W>(kinds: Record<K, ApprovalKind<W>>) {
  const ids = Object.keys(kinds) as K[];
  /** The kinds the holder may decide somewhere, as the platform lists them. */
  const decidable = (holder: PermissionHolder): K[] =>
    ids.filter((id) => {
      const where = decidesAt(holder, kinds[id].code);
      return where === 'all' || (kinds[id].tenantWide !== true && where.length > 0);
    });
  /** The branches the list can hold for this holder: every one, or those their grants name. */
  const branches = (holder: PermissionHolder): 'all' | string[] => {
    const found = new Set<string>();
    for (const id of decidable(holder)) {
      const where = decidesAt(holder, kinds[id].code);
      if (where === 'all') return 'all';
      for (const branchId of where) found.add(branchId);
    }
    return [...found];
  };
  /** What a request is and where it is decided. A kind this version doesn't know has no page yet. */
  const describe = (approval: { type: string } & W): { kind: string; href: string | null } => {
    const id = ids.find((known) => known === approval.type);
    return id === undefined
      ? { kind: 'Other', href: null }
      : { kind: kinds[id].label, href: kinds[id].href(approval) };
  };
  return { decidable, branches, describe };
}

export interface ApprovalQuery<K extends string> {
  kind?: K;
  branchId?: string;
  /** The reader's own requests, instead of everybody else's. */
  own?: true;
  page: number;
  size: number;
}

/** URL to validated query. A kind the reader may not decide is dropped: the platform refuses it. */
export function parseApprovalQuery<K extends string>(
  params: URLSearchParams,
  kinds: readonly K[],
): ApprovalQuery<K> {
  const query: ApprovalQuery<K> = parsePaging(params, 20);
  const kind = kinds.find((id) => id === params.get('type'));
  const branch = uuidSchema.safeParse(params.get('branch_id'));
  if (kind) query.kind = kind;
  if (branch.success) query.branchId = branch.data;
  if (params.get('own') === 'true') query.own = true;
  return query;
}

export const approvalsApiPath = (
  api: string,
  { kind, branchId, own, page, size }: ApprovalQuery<string>,
) => `${api}${toQueryString({ type: kind, branch_id: branchId, own: own && 'true', page, size })}`;
