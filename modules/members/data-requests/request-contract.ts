import { z } from 'zod';
import { businessDateSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** What a member asks about their own data (platform #780). It names the member by id (MG-14). */
export const dataRequestSchema = z
  .object({
    id: uuidSchema,
    member_id: uuidSchema,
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
  .object({ member_id: uuidSchema, member_status: z.string(), closed_on: businessDateSchema })
  .transform((record) => ({
    memberId: record.member_id,
    status: record.member_status,
    closedOn: record.closed_on,
  }));
export type ExpiredRecord = z.output<typeof expiredRecordSchema>;
export const expiredRecordPageSchema = pageSchema(expiredRecordSchema);
