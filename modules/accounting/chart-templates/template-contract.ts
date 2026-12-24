import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';

/** Wire shapes for chart templates and their adoptions (platform #523). Statuses, schemes and the
 * account's own values are open strings, as everywhere in the chart. */
export const chartTemplateSchema = z
  .object({
    id: uuidSchema,
    code: z.string(),
    version_number: z.number().int(),
    name: z.string(),
    effective_from: businessDateSchema,
  })
  .transform((template) => ({
    id: template.id,
    code: template.code,
    versionNumber: template.version_number,
    name: template.name,
    effectiveFrom: template.effective_from,
  }));

export type ChartTemplate = z.output<typeof chartTemplateSchema>;

export const chartTemplatePageSchema = pageSchema(chartTemplateSchema);

/** One account of a template. A tenant's read names it in the language asked for alone. */
export const templateAccountSchema = z
  .object({
    account_code: z.string(),
    parent_code: z.string().nullable(),
    account_class: z.string(),
    usage: z.string(),
    is_contra_account: z.boolean(),
    manual_posting_allowed: z.boolean(),
    control_subledger_kind: z.string().nullable(),
    designation: z.string().nullable(),
    balance_watch: z.string().nullable(),
    names: z.record(z.string(), z.string()),
    // Scheme, then statement or return code, then the line's code.
    classifications: z.record(z.string(), z.record(z.string(), z.string())),
  })
  .transform((account) => ({
    code: account.account_code,
    parentCode: account.parent_code,
    accountClass: account.account_class,
    usage: account.usage,
    isContraAccount: account.is_contra_account,
    manualPostingAllowed: account.manual_posting_allowed,
    controlSubledgerKind: account.control_subledger_kind,
    designation: account.designation,
    balanceWatch: account.balance_watch,
    names: account.names,
    lines: Object.entries(account.classifications).flatMap(([scheme, lines]) =>
      Object.values(lines).map((lineCode) => ({ scheme, lineCode })),
    ),
  }));

export type TemplateAccount = z.output<typeof templateAccountSchema>;

export const templateAccountPageSchema = pageSchema(templateAccountSchema);

/** A request to adopt a template. `accountCount` is set only once it is approved. */
export const adoptionSchema = z
  .object({
    id: uuidSchema,
    chart_template_id: uuidSchema,
    language_code: z.string(),
    status: z.string(),
    account_count: z.number().int().nullable(),
    status_reason: z.string().nullable(),
    created_by: uuidSchema,
    created_at: instantSchema,
    decided_by: uuidSchema.nullable(),
    decided_at: instantSchema.nullable(),
  })
  .transform((adoption) => ({
    id: adoption.id,
    templateId: adoption.chart_template_id,
    languageCode: adoption.language_code,
    status: adoption.status,
    accountCount: adoption.account_count,
    statusReason: adoption.status_reason,
    createdBy: adoption.created_by,
    createdAt: adoption.created_at,
    decidedBy: adoption.decided_by,
    decidedAt: adoption.decided_at,
  }));

export type Adoption = z.output<typeof adoptionSchema>;

export const adoptionPageSchema = pageSchema(adoptionSchema);
