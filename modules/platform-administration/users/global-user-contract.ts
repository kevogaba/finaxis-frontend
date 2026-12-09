import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import {
  MEMBERSHIP_STATUSES,
  MEMBERSHIP_TYPES,
  USER_STATUSES,
} from '@/modules/administration/users/user-contract';

/** `sort_by` allow-list for `GET /platform/users` (BG-10); anything else is a 400 (BG-26). */
export const GLOBAL_USER_SORT_FIELDS = [
  'createdAt',
  'username',
  'displayName',
  'email',
  'userStatus',
] as const;
export type GlobalUserSortField = (typeof GLOBAL_USER_SORT_FIELDS)[number];

const accountFields = {
  id: uuidSchema,
  username: z.string(),
  email: z.string(),
  display_name: z.string(),
  user_status: z.enum(USER_STATUSES),
  created_at: instantSchema,
  membership_count: z.number().int().nonnegative(),
};

/** `GlobalUserSummaryResponse`: an account in the directory. `membership_count` is every
 * membership, in any institution and status. */
const globalUserSummarySchema = z.object(accountFields).transform((user) => ({
  id: user.id,
  username: user.username,
  email: user.email,
  displayName: user.display_name,
  userStatus: user.user_status,
  createdAt: user.created_at,
  membershipCount: user.membership_count,
}));

export type GlobalUserSummary = z.output<typeof globalUserSummarySchema>;

export const globalUserPageSchema = pageSchema(globalUserSummarySchema);

/** `GlobalUserMembershipResponse`: one membership and the institution it belongs to. The platform
 * organisation's own membership is among them. */
const globalUserMembershipSchema = z
  .object({
    membership_id: uuidSchema,
    organisation_id: uuidSchema,
    tenant_code: z.string(),
    organisation_name: z.string(),
    membership_status: z.enum(MEMBERSHIP_STATUSES),
    membership_type: z.enum(MEMBERSHIP_TYPES),
    created_at: instantSchema,
  })
  .transform((membership) => ({
    membershipId: membership.membership_id,
    organisationId: membership.organisation_id,
    tenantCode: membership.tenant_code,
    organisationName: membership.organisation_name,
    status: membership.membership_status,
    type: membership.membership_type,
    createdAt: membership.created_at,
  }));

export type GlobalUserMembership = z.output<typeof globalUserMembershipSchema>;

/** `GlobalUserDetailResponse`: the account, its memberships (at most 100, newest first, while
 * `membership_count` is the full count) and the platform-only phone and last sign-in. Both are
 * always sent and null when unknown: no phone recorded, or the account never signed in. An absent
 * key reads as null too, so a missing one never fails the page. */
export const globalUserDetailSchema = z
  .object({
    ...accountFields,
    memberships: z.array(globalUserMembershipSchema),
    phone_e164: z.string().nullish(),
    last_login_at: instantSchema.nullish(),
  })
  .transform((user) => ({
    id: user.id,
    username: user.username,
    email: user.email,
    displayName: user.display_name,
    userStatus: user.user_status,
    createdAt: user.created_at,
    membershipCount: user.membership_count,
    memberships: user.memberships,
    phoneE164: user.phone_e164 ?? null,
    lastLoginAt: user.last_login_at ?? null,
  }));

export type GlobalUserDetail = z.output<typeof globalUserDetailSchema>;
