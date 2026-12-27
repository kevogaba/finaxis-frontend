import { z } from 'zod';
import { businessDateSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** What a member agreed to or refused (platform #780). Entries are added and never changed. */
const consentSchema = z
  .object({
    id: uuidSchema,
    purpose: z.string(),
    channel: z.string().nullable(),
    granted: z.boolean(),
    method: z.string(),
    wording_version: z.string(),
    recorded_at: z.string(),
    given_on: businessDateSchema.nullable(),
  })
  .transform((entry) => ({
    id: entry.id,
    purpose: entry.purpose,
    /** `null` covers every channel. */
    channel: entry.channel,
    granted: entry.granted,
    method: entry.method,
    wording: entry.wording_version,
    recordedAt: entry.recorded_at,
    /** The day on the paper form, where an import states it. */
    givenOn: entry.given_on,
  }));

export type Consent = z.output<typeof consentSchema>;

export const memberConsentsSchema = z
  .object({
    /** The newest entry per purpose and channel, so two of one purpose can disagree: the later wins. */
    current: z.array(consentSchema),
    history: pageSchema(consentSchema),
    /** The version of the wording the society uses now, by purpose, where its settings hold one. */
    current_wordings: z.record(z.string(), z.string()).default({}),
  })
  .transform(({ current_wordings: wordings, ...consents }) => ({ ...consents, wordings }));
