import { z } from 'zod';
import { MEMBER_TYPES, type MemberType } from '@/modules/administration/bylaws/bylaw-contract';

/** `MemberCaptureOptionsResponse`: what an application can be started with today. */
export const captureOptionsSchema = z
  .object({
    member_types: z.array(z.string()),
    languages: z.array(z.string()),
    default_language: z.string(),
    blocked_by: z.array(z.string()),
  })
  .transform((options) => ({
    /** Only the types this app has a form for. */
    memberTypes: options.member_types.filter((type): type is MemberType =>
      MEMBER_TYPES.some((known) => known === type),
    ),
    languages: options.languages,
    defaultLanguage: options.default_language,
    blockedBy: options.blocked_by,
  }));
export type CaptureOptions = z.output<typeof captureOptionsSchema>;

/** Where on an application a requirement is put right (`RequirementSection`). */
export const REQUIREMENT_SECTIONS = [
  'BRANCH',
  'BY_LAWS',
  'SIGNATORIES',
  'PERSONAL_DETAILS',
  'ADDRESS',
  'IDENTIFIERS',
  'DOCUMENTS',
  'RELATED_PARTIES',
  'CONSENT',
] as const;

const requirementSchema = z.object({
  code: z.string(),
  section: z.enum(REQUIREMENT_SECTIONS),
  /** A document or identifier type, never a value. */
  item: z.string().nullable(),
});

/** `UpkeepReadinessResponse`: what keeps a change or a KYC review of a member from being done. */
export const upkeepReadinessSchema = z
  .object({ requirements: z.array(requirementSchema), blocked_by: z.array(z.string()) })
  .transform(({ requirements, blocked_by: blockedBy }) => ({ requirements, blockedBy }));
export type UpkeepReadiness = z.output<typeof upkeepReadinessSchema>;

/** `MemberReadinessResponse`: everything a draft still lacks, by the checks submission makes. */
export const readinessSchema = z
  .object({
    requirements: z.array(requirementSchema),
    warnings: z.array(z.string()),
    /** Why the list can be short: the sources with nothing to check against. */
    blocked_by: z.array(z.string()),
  })
  .transform(({ requirements, warnings, blocked_by }) => ({
    requirements,
    warnings,
    blockedBy: blocked_by,
  }));
export type Readiness = z.output<typeof readinessSchema>;
export type Requirement = Readiness['requirements'][number];
