import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * A row of the society's register (`GET /api/v1/members`, platform #532, ADR 0062). It carries no
 * identity number and no date of birth. The type and status stay plain strings, so a value the
 * platform adds shows in words instead of failing the page.
 */
export const memberSummarySchema = z
  .object({
    id: uuidSchema,
    /** Issued at admission: `null` until then. */
    member_number: z.string().nullable(),
    member_type: z.string(),
    status: z.string(),
    home_branch_id: uuidSchema,
    /** The branch's name today, whether or not the reader holds `branch.view`. */
    home_branch_name: z.string(),
    display_name: z.string(),
    /** When the application was started. */
    created_at: instantSchema,
    /** When it was last submitted; `null` for one that never was. */
    submitted_at: instantSchema.nullable(),
    /** When their details were erased on request; the name then reads `[erased]`. */
    erased_at: instantSchema.nullish(),
    row_version: z.number().int(),
  })
  .transform((member) => ({
    id: member.id,
    memberNumber: member.member_number,
    memberType: member.member_type,
    status: member.status,
    homeBranchId: member.home_branch_id,
    homeBranchName: member.home_branch_name,
    displayName: member.display_name,
    createdAt: member.created_at,
    submittedAt: member.submitted_at,
    erasedAt: member.erased_at ?? null,
    rowVersion: member.row_version,
  }));

export type MemberSummary = z.output<typeof memberSummarySchema>;

export const memberPageSchema = pageSchema(memberSummarySchema);

/** The states of an admitted member. Every other state is an application's, never the register's. */
export const REGISTER_STATUSES = ['ACTIVE', 'DORMANT', 'SUSPENDED', 'EXITING', 'EXITED'] as const;

export type RegisterStatus = (typeof REGISTER_STATUSES)[number];
