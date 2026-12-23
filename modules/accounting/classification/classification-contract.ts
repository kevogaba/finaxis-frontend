import { z } from 'zod';
import { pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * Wire shapes for account classification (completion contract, section 11; platform
 * `ClassificationController` and `GlAccountClassificationController`). Schemes and sections are open
 * strings: a value the platform adds later displays as `Unknown (VALUE)`.
 */
const labelsSchema = z.record(z.string(), z.string());

/** One of an account's reporting lines. A replaced line arrives as its successor in force. */
export const classificationSchema = z
  .object({
    scheme: z.string(),
    statement_code: z.string(),
    reporting_line_id: uuidSchema,
    line_code: z.string(),
    labels: labelsSchema,
    in_force: z.boolean(),
  })
  .transform((row) => ({
    scheme: row.scheme,
    statementCode: row.statement_code,
    lineId: row.reporting_line_id,
    lineCode: row.line_code,
    labels: row.labels,
    inForce: row.in_force,
  }));
export type Classification = z.output<typeof classificationSchema>;
export const classificationPageSchema = pageSchema(classificationSchema);

export const reportingLineSchema = z
  .object({
    id: uuidSchema,
    scheme: z.string(),
    statement_code: z.string(),
    section: z.string().nullable(),
    line_code: z.string(),
    labels: labelsSchema,
  })
  .transform((line) => ({
    id: line.id,
    scheme: line.scheme,
    statementCode: line.statement_code,
    section: line.section,
    lineCode: line.line_code,
    labels: line.labels,
  }));
export type ReportingLine = z.output<typeof reportingLineSchema>;
export const reportingLinePageSchema = pageSchema(reportingLineSchema);

export const requirementsSchema = z
  .object({ pack_bound: z.boolean(), required_schemes: z.array(z.string()) })
  .transform((row) => ({ packBound: row.pack_bound, requiredSchemes: row.required_schemes }));
export type ClassificationRequirements = z.output<typeof requirementsSchema>;

export const unclassifiedAccountSchema = z
  .object({
    account_id: uuidSchema,
    code: z.string(),
    name: z.string(),
    account_class: z.string(),
    status: z.string(),
    missing: z.array(z.string()),
  })
  .transform((row) => ({
    accountId: row.account_id,
    code: row.code,
    name: row.name,
    accountClass: row.account_class,
    status: row.status,
    missing: row.missing,
  }));
export type UnclassifiedAccount = z.output<typeof unclassifiedAccountSchema>;
export const unclassifiedPageSchema = pageSchema(unclassifiedAccountSchema);
