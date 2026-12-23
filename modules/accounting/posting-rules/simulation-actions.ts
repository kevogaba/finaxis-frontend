'use server';

import { unstable_rethrow } from 'next/navigation';
import { z } from 'zod';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { toWireDate } from '@/lib/accounting/wire-date';
import { runServerAction, type ActionResult } from '@/lib/api/action-result';
import { load } from '@/lib/api/load';
import { apiPost } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { holdsAccountingCode } from '../accounting-permissions';
import { factsJsonSchema, POSTING_DATE_REQUIRED } from './facts-schema';
import { dryRunSchema, previewSchema, type SimulatedLeg } from './posting-rule-contract';
import {
  ACCOUNTS,
  COMMON,
  namedFailure,
  SAMPLE,
  say,
  SHAPE,
  type Failures,
} from './posting-rule-failures';
import {
  getPostingRule,
  getRuleVersion,
  ruleAccounts,
  ruleFunctionalCurrency,
} from './posting-rule-service';
import { ruleFields } from './rule-form-schema';
import { problemText, type Simulation, type SimulationState } from './simulation';

const FAILURES: Failures = { ...COMMON, ...ACCOUNTS, ...SHAPE, ...SAMPLE };

const holderNow = async () => {
  const selected = await getCurrentContextProfile();
  return permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
};
type Holder = Awaited<ReturnType<typeof holderNow>>;

/** The legs with their accounts named, where this person may read the chart. */
async function labelled(holder: Holder, legs: readonly SimulatedLeg[]) {
  const accounts = holdsAccountingCode(holder, 'gl_account.view')
    ? await ruleAccounts([...new Set(legs.map((leg) => leg.accountId))])
    : new Map<string, never>();
  return legs.map((leg) => {
    const account = accounts.get(leg.accountId);
    return { ...leg, accountLabel: account ? `${account.code} · ${account.name}` : null };
  });
}

const LOST = {
  ok: false,
  formError: 'Something went wrong. Nothing was posted, so you can try again.',
  fieldErrors: {},
  code: null,
  requestId: null,
} as const;

/** Runs the call and hands back what it found. Neither route changes anything, so a lost call is
 * only worth trying again. */
async function simulate<Schema extends z.ZodType>(
  schema: Schema,
  formData: FormData,
  failures: Failures,
  run: (input: z.output<Schema>) => Promise<Simulation>,
): Promise<SimulationState> {
  const found: Simulation[] = [];
  try {
    const result: ActionResult = namedFailure(
      await runServerAction(schema, formData, async (input) => {
        found.push(await run(input));
      }),
      failures,
    );
    if (!result.ok) return result;
  } catch (error) {
    unstable_rethrow(error);
  }
  const [simulation] = found;
  return simulation ? { ok: true, simulation } : LOST;
}

const sample = {
  facts: factsJsonSchema,
  mappingSetId: uuidSchema.or(z.literal('')).optional(),
  /** Minted for every run: a repeated key would answer with the earlier result. */
  idempotencyKey: z.uuid(),
};
const sampleBody = (input: { facts: unknown; mappingSetId?: string }) => ({
  facts: input.facts,
  mode: 'REPORT_PROBLEM',
  ...(input.mappingSetId ? { mapping_set_id: input.mappingSetId } : {}),
});

const previewInput = z.object({ versionId: uuidSchema, ...sample });

/** POST .../preview: what this version would post, whatever its status. Writes nothing. */
export async function previewVersionAction(
  versionId: string,
  _previous: SimulationState | null,
  formData: FormData,
): Promise<SimulationState> {
  formData.set('versionId', versionId);
  return simulate(previewInput, formData, FAILURES, async (input) => {
    const found = previewSchema.parse(
      await apiPost(
        `/api/v1/accounting/posting-rule-versions/${input.versionId}/preview`,
        sampleBody(input),
        input.idempotencyKey,
      ),
    );
    const [legs, version] = await Promise.all([
      holderNow().then((holder) => labelled(holder, found.legs)),
      load(getRuleVersion(input.versionId)),
    ]);
    return {
      legs,
      problem: problemText(found.problemCode),
      functionalCurrency: found.functionalCurrency,
      otherCurrency: !found.ruleTakesCurrency,
      settles: version.ok && version.value.legs.some((leg) => leg.settlesAtCarrying),
      version: null,
    };
  });
}

const dryRunInput = z.object({
  eventCode: ruleFields.eventCode,
  productClass: ruleFields.productClass,
  postingDate: z.iso.date({ error: POSTING_DATE_REQUIRED }).transform(toWireDate),
  ...sample,
});

const DRY_RUN_FAILURES: Failures = {
  ...FAILURES,
  posting_rule_not_found: say(
    'No approved rule answers this event on this date. Check the event code, the product class, the currency and the date.',
  ),
  posting_rule_ambiguous: say(
    'Two rules answer this event equally well, so a posting would be refused. One names the product class and the other the currency: make a rule that names both, or retire one.',
  ),
};

/** POST .../dry-run: what the event would post on a date. The platform picks the rule. */
export async function dryRunAction(
  _previous: SimulationState | null,
  formData: FormData,
): Promise<SimulationState> {
  return simulate(dryRunInput, formData, DRY_RUN_FAILURES, async (input) => {
    const found = dryRunSchema.parse(
      await apiPost(
        '/api/v1/accounting/posting-rules/dry-run',
        {
          event_code: input.eventCode,
          ...(input.productClass ? { product_class: input.productClass } : {}),
          posting_date: input.postingDate,
          ...sampleBody(input),
        },
        input.idempotencyKey,
      ),
    );
    const holder = await holderNow();
    const [legs, functionalCurrency, version] = await Promise.all([
      labelled(holder, found.legs),
      ruleFunctionalCurrency(holder),
      load(getRuleVersion(found.versionId)),
    ]);
    const rule = version.ok ? await load(getPostingRule(version.value.ruleId)) : null;
    return {
      legs,
      problem: problemText(found.problemCode),
      functionalCurrency,
      otherCurrency: false,
      settles: version.ok && version.value.legs.some((leg) => leg.settlesAtCarrying),
      version:
        version.ok && rule?.ok
          ? {
              href: `/accounting/posting-rules/${rule.value.id}/versions/${version.value.id}`,
              label: `${rule.value.code}, version ${String(version.value.number)}`,
            }
          : null,
    };
  });
}
