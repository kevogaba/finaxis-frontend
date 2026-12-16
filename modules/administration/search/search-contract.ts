import { z } from 'zod';

export const SEARCH_MIN = 2;
export const SEARCH_MAX = 64;

const hit = { id: z.string(), label: z.string(), status: z.string() };

/**
 * `GET /tenant/search` (BG-19): at most 10 hits per group and no counts. A group the caller may
 * not view has no key, so every group is optional here; an empty array is a viewable group with no
 * match. A caller who views none of the four is a 403, not an empty body.
 */
export const searchResultSchema = z
  .object({
    users: z.array(z.object({ ...hit, email: z.string() })).optional(),
    branches: z.array(z.object({ ...hit, branch_code: z.string() })).optional(),
    roles: z.array(z.object({ ...hit, role_code: z.string() })).optional(),
    memberships: z.array(z.object({ ...hit, membership_type: z.string() })).optional(),
  })
  .transform((result) => ({
    users: result.users?.map((user) => ({
      id: user.id,
      label: user.label,
      status: user.status,
      secondary: user.email,
    })),
    branches: result.branches?.map((branch) => ({
      id: branch.id,
      label: branch.label,
      status: branch.status,
      secondary: branch.branch_code,
    })),
    roles: result.roles?.map((role) => ({
      id: role.id,
      label: role.label,
      status: role.status,
      secondary: role.role_code,
    })),
    memberships: result.memberships?.map((membership) => ({
      id: membership.id,
      label: membership.label,
      status: membership.status,
      secondary: membership.membership_type,
    })),
  }));

export type SearchResult = z.output<typeof searchResultSchema>;

const outputHit = z.object({
  id: z.string(),
  label: z.string(),
  status: z.string(),
  secondary: z.string(),
});

/** What `app/api/tenant/search` answers the browser: `searchResultSchema`'s output, so the box
 * validates it instead of trusting a cast. */
export const searchResponseSchema = z.object({
  users: z.array(outputHit).optional(),
  branches: z.array(outputHit).optional(),
  roles: z.array(outputHit).optional(),
  memberships: z.array(outputHit).optional(),
});
