import { z } from 'zod';
import { keysetPageSchema } from '@/lib/api/cursor-paging';
import { uuidSchema } from '@/lib/api/wire';

/** Wire shapes for posting rules and their versions (completion contract, section 10). Enumerations are
 * open strings: a value the platform adds parses and displays as `Unknown (VALUE)`. */
export const postingRuleSchema = z
  .object({
    id: uuidSchema,
    code: z.string(),
    name: z.string(),
    description: z.string().nullable(),
    selector: z.object({
      event_code: z.string(),
      product_class: z.string().nullable(),
      currency_code: z.string().nullable(),
    }),
  })
  .transform((rule) => ({
    id: rule.id,
    code: rule.code,
    name: rule.name,
    description: rule.description,
    eventCode: rule.selector.event_code,
    productClass: rule.selector.product_class,
    currencyCode: rule.selector.currency_code,
  }));

export type PostingRule = z.output<typeof postingRuleSchema>;

export const postingRulePageSchema = keysetPageSchema(postingRuleSchema);

const versionFields = {
  id: uuidSchema,
  rule_id: uuidSchema,
  version_number: z.number().int(),
  status: z.string(),
  effective_from: z.string(),
  effective_to: z.string().nullable(),
  description: z.string().nullable(),
  status_reason: z.string().nullable(),
  row_version: z.number().int(),
};

const summaryWire = z.object(versionFields);

const toSummary = (version: z.output<typeof summaryWire>) => ({
  id: version.id,
  ruleId: version.rule_id,
  number: version.version_number,
  status: version.status,
  /** Both dates are `dd-MM-yyyy`, as on the wire. The window includes both. */
  effectiveFrom: version.effective_from,
  effectiveTo: version.effective_to,
  description: version.description,
  statusReason: version.status_reason,
  rowVersion: version.row_version,
});

export const versionSummarySchema = summaryWire.transform(toSummary);

export type VersionSummary = z.output<typeof versionSummarySchema>;

export const versionSummaryPageSchema = keysetPageSchema(versionSummarySchema);

const legSchema = z
  .object({
    leg_number: z.number().int(),
    side: z.string().nullable(),
    account_id: uuidSchema.nullable(),
    account_role: z.string().nullable(),
    amount_source: z.string().nullable(),
    amount_percentage: z.string(),
    is_residual: z.boolean(),
    is_rounding: z.boolean(),
    settles_at_carrying: z.boolean(),
    narrative: z.string().nullable(),
  })
  .transform((leg) => ({
    number: leg.leg_number,
    side: leg.side,
    accountId: leg.account_id,
    accountRole: leg.account_role,
    /** The fact the leg draws on. `null` on the rounding leg, which has no side either. */
    amountSource: leg.amount_source,
    percentage: leg.amount_percentage,
    isResidual: leg.is_residual,
    isRounding: leg.is_rounding,
    settlesAtCarrying: leg.settles_at_carrying,
    narrative: leg.narrative,
  }));

export type RuleLeg = z.output<typeof legSchema>;

export const ruleVersionSchema = z
  .object({ ...versionFields, legs: z.array(legSchema) })
  .transform(({ legs, ...summary }) => ({ ...toSummary(summary), legs }));

export type RuleVersion = z.output<typeof ruleVersionSchema>;
