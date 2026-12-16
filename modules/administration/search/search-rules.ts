import { humanizeEnum } from '@/components/data-display/status-chip';
import type { z } from 'zod';
import type { searchResponseSchema } from './search-contract';

/** The groups as the box receives them: each present only when the caller may view it. */
type SearchGroups = z.output<typeof searchResponseSchema>;

export type SearchGroup = 'People' | 'Members' | 'Branches' | 'Roles';

export interface SearchOption {
  group: SearchGroup;
  id: string;
  label: string;
  secondary: string;
  status: string;
  /** Null when the caller may not open the record: the hit is listed but not selectable. */
  href: string | null;
}

/** The query as the platform reads it: trimmed, then 2-64 characters. Null is "too short". */
export function searchText(raw: string): string | null {
  const text = raw.trim();
  return text.length >= 2 ? text.slice(0, 64) : null;
}

/** Flat, grouped options in the order People, Members, Branches, Roles. A member hit carries the
 * membership id, so it opens through a resolver page that finds the user. */
export function searchOptions(
  result: SearchGroups,
  { canOpenMembers }: { canOpenMembers: boolean },
): SearchOption[] {
  const option = (
    group: SearchGroup,
    href: (id: string) => string | null,
    hits: SearchGroups['users'],
    secondary: (value: string) => string = (value) => value,
  ): SearchOption[] =>
    (hits ?? []).map((hit) => ({
      group,
      id: hit.id,
      label: hit.label,
      secondary: secondary(hit.secondary),
      status: hit.status,
      href: href(hit.id),
    }));
  return [
    ...option('People', (id) => `/admin/users/${id}`, result.users),
    ...option(
      'Members',
      // The record that opens is the user's, which needs `user.view` as well as `membership.view`.
      (id) => (canOpenMembers ? `/admin/users/by-membership/${id}` : null),
      result.memberships,
      (value) =>
        canOpenMembers ? humanizeEnum(value) : `${humanizeEnum(value)} · needs user access`,
    ),
    ...option('Branches', (id) => `/admin/branches/${id}`, result.branches),
    ...option('Roles', (id) => `/admin/roles/${id}`, result.roles),
  ];
}
