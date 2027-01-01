import { z } from 'zod';
import { businessDateSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { decisionSchema } from '../lending-decision';

/** The society's core capital on a day (platform #606, `CoreCapitalController`). */
export const capitalSchema = z
  .object({
    id: uuidSchema,
    as_of: businessDateSchema,
    amount: z.string(),
    currency_code: z.string().regex(/^[A-Z]{3}$/),
    source_note: z.string(),
    decision: decisionSchema,
  })
  .transform((figure) => ({
    id: figure.id,
    asOf: figure.as_of,
    amount: figure.amount,
    currencyCode: figure.currency_code,
    source: figure.source_note,
    ...figure.decision,
  }));
export type CapitalFigure = z.output<typeof capitalSchema>;
export const capitalPageSchema = pageSchema(capitalSchema);
