import { z } from 'zod';
import { businessDateSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/**
 * What a regulatory pack carries for accounting: its chart templates and its reporting lines
 * (platform #523, `PlatformChartTemplateController`). Migrations write them, so all of it is read
 * only. Statuses, schemes and sections are open strings, as in the accounting contracts.
 */
export const packTemplateSchema = z
  .object({
    id: uuidSchema,
    pack_id: uuidSchema,
    code: z.string(),
    version_number: z.number().int(),
    name: z.string(),
    status: z.string(),
    effective_from: businessDateSchema,
  })
  .transform((template) => ({
    id: template.id,
    packId: template.pack_id,
    code: template.code,
    versionNumber: template.version_number,
    name: template.name,
    status: template.status,
    effectiveFrom: template.effective_from,
  }));

export type PackTemplate = z.output<typeof packTemplateSchema>;

export const packTemplatePageSchema = pageSchema(packTemplateSchema);

export const packReportingLineSchema = z
  .object({
    id: uuidSchema,
    scheme: z.string(),
    statement_code: z.string(),
    section: z.string().nullable(),
    line_code: z.string(),
    labels: z.record(z.string(), z.string()),
    effective_from: businessDateSchema,
    effective_to: businessDateSchema.nullable(),
  })
  .transform((line) => ({
    id: line.id,
    scheme: line.scheme,
    statementCode: line.statement_code,
    section: line.section,
    lineCode: line.line_code,
    labels: line.labels,
    effectiveFrom: line.effective_from,
    effectiveTo: line.effective_to,
  }));

export type PackReportingLine = z.output<typeof packReportingLineSchema>;

export const packReportingLinePageSchema = pageSchema(packReportingLineSchema);
