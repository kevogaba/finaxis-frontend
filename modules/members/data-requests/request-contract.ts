import { z } from 'zod';
import { businessDateSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** Whose it is, for a reader who may not open the member's record. */
const whose = {
  /** `null` before admission. */
  member_number: z.string().nullish(),
  display_name: z.string().nullish(),
};

/** What a member asks about their own data (platform #780). */
export const dataRequestSchema = z
  .object({
    id: uuidSchema,
    member_id: uuidSchema,
    ...whose,
    kind: z.string(),
    status: z.string(),
    received_on: businessDateSchema,
    due_on: businessDateSchema.nullable(),
    overdue: z.boolean(),
    outcome_code: z.string().nullable(),
    refusal_reason: z.string().nullable(),
    recorded_by: uuidSchema,
    completed_by: uuidSchema.nullable(),
    completed_at: z.string().nullable(),
    subject: z
      .object({
        member_number: z.string().nullable(),
        display_name: z.string(),
        status: z.string(),
      })
      .nullish(),
  })
  .transform((request) => ({
    id: request.id,
    memberId: request.member_id,
    memberNumber: request.member_number ?? null,
    memberName: request.display_name ?? null,
    kind: request.kind,
    status: request.status,
    receivedOn: request.received_on,
    dueOn: request.due_on,
    overdue: request.overdue,
    outcome: request.outcome_code,
    refusalReason: request.refusal_reason,
    recordedBy: request.recorded_by,
    completedBy: request.completed_by,
    completedAt: request.completed_at,
    /** Whose details an erasure takes away, for the person who approves it. */
    subject: request.subject
      ? {
          memberNumber: request.subject.member_number,
          displayName: request.subject.display_name,
          status: request.subject.status,
        }
      : null,
  }));
export type DataRequest = z.output<typeof dataRequestSchema>;
export const dataRequestPageSchema = pageSchema(dataRequestSchema);

const expiredRecordSchema = z
  .object({
    member_id: uuidSchema,
    ...whose,
    member_status: z.string(),
    closed_on: businessDateSchema,
  })
  .transform((record) => ({
    memberId: record.member_id,
    memberNumber: record.member_number ?? null,
    memberName: record.display_name ?? null,
    status: record.member_status,
    closedOn: record.closed_on,
  }));
export type ExpiredRecord = z.output<typeof expiredRecordSchema>;
export const expiredRecordPageSchema = pageSchema(expiredRecordSchema);

/** The days the regulations give to answer a request; `null` where they give none. */
export const responsePeriodSchema = z
  .object({ response_days: z.number().int().nullable() })
  .transform(({ response_days: days }) => days);
