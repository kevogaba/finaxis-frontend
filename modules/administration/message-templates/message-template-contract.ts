import { z } from 'zod';
import { instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * The texts of the messages to applicants and members (`GET /api/v1/tenant/notification-templates`,
 * platform #536, ADR 0062 W7): the platform's own and, beside them, the institution's.
 */
export const messageTemplateSchema = z
  .object({
    id: uuidSchema,
    event_code: z.string(),
    channel: z.string(),
    language: z.string(),
    subject: z.string().nullish(),
    body: z.string(),
    active: z.boolean(),
    scope: z.enum(['PLATFORM', 'TENANT']),
    updated_at: instantSchema,
    row_version: z.number().int(),
    /** What its text may hold, and what it can't leave out: the event's, not this text's. */
    placeholders: z.array(z.string()),
    required_placeholders: z.array(z.string()),
  })
  .transform((template) => ({
    id: template.id,
    eventCode: template.event_code,
    channel: template.channel,
    language: template.language,
    subject: template.subject ?? null,
    body: template.body,
    active: template.active,
    own: template.scope === 'TENANT',
    updatedAt: template.updated_at,
    rowVersion: template.row_version,
    placeholders: template.placeholders,
    requiredPlaceholders: template.required_placeholders,
  }));

export type MessageTemplate = z.output<typeof messageTemplateSchema>;

export const messageTemplatePageSchema = pageSchema(messageTemplateSchema);
