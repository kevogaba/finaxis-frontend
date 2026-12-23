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

/** What a posting would do, on a preview or a dry run. The platform names neither the leg nor the
 * account's code, and reports the first defect only. */
const simulationFields = {
  legs: z.array(
    z
      .object({
        account_id: uuidSchema,
        side: z.string(),
        amount: z.string(),
        currency_code: z.string(),
        narrative: z.string().nullable(),
        subledger_reference: z.string().nullable(),
        functional_per_unit_rate: z.string().nullable(),
        functional_amount: z.string().nullable(),
      })
      .transform((leg) => ({
        accountId: leg.account_id,
        side: leg.side,
        amount: leg.amount,
        currencyCode: leg.currency_code,
        narrative: leg.narrative,
        reference: leg.subledger_reference,
        rate: leg.functional_per_unit_rate,
        /** Set only when a rate was given, so `null` on a leg in the organisation's own currency. */
        functionalAmount: leg.functional_amount,
      })),
  ),
  problem: z.object({ code: z.string() }).nullish(),
};

export const previewSchema = z
  .object({
    ...simulationFields,
    functional_currency: z.string(),
    selector_matches_facts_currency: z.boolean(),
  })
  .transform((preview) => ({
    legs: preview.legs,
    problemCode: preview.problem?.code ?? null,
    functionalCurrency: preview.functional_currency,
    ruleTakesCurrency: preview.selector_matches_facts_currency,
  }));

export const dryRunSchema = z
  .object({ ...simulationFields, posting_rule_version_id: uuidSchema })
  .transform((run) => ({
    legs: run.legs,
    problemCode: run.problem?.code ?? null,
    versionId: run.posting_rule_version_id,
  }));

export type SimulatedLeg = z.output<typeof previewSchema>['legs'][number];
