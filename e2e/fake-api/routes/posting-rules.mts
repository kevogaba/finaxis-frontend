import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import { objectBody, problem, readBody, readVersionField, sendJson, UUID } from '../http.mts';
import type { Violation } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { keysetPage } from '../keyset.mts';
import {
  businessDateIsoOf,
  GREENFIELD_FUNCTIONAL_CURRENCY,
  isoOfWire,
  wireOfIso,
} from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { accountRefusal, requireExchangeShape, requireShape, simulate } from '../rule-engine.mts';
import type { Fact, Simulation } from '../rule-engine.mts';
import { ACCOUNTING_SCENARIO_IDS } from '../scenarios.mts';
import type { FakePostingRule, FakeRuleLeg, FakeRuleVersion, RunState } from '../state.mts';
import { ACCOUNT_ROLE_NAMES, mappingSetsOf } from './account-mappings.mts';
import { chartOf, glAccountIdForCode } from './gl-accounts.mts';

/**
 * Posting rules and their versions (`PostingRuleController`, `PostingRuleVersionController`,
 * completion contract section 10). Keyset lists; a full last page still gives a cursor.
 *
 * Not modelled: rate limits, a lost concurrent write (`posting_rule_version_stale` comes only from a
 * PATCH's `row_version`), a fact's branch, and what `rule-engine.mts` names. A preview and a dry run
 * answer in either mode; the pages always ask for `REPORT_PROBLEM`.
 *
 * Seed (per run, on first use): 12 rules, ids `postingRuleSeedId(1)` to `(12)`, in code order; the
 * versions' ids are `ruleVersionSeedId(rule, version)`.
 */

type Member = 'accountant' | 'approver' | 'allRoles';

const pad = (n: number, width: number): string => String(n).padStart(width, '0');
export const postingRuleSeedId = (rule: number): string =>
  `ed000000-0000-4000-8000-${pad(rule, 12)}`;
export const ruleVersionSeedId = (rule: number, version: number): string =>
  `ee000000-0000-4000-8000-${pad(rule * 100 + version, 12)}`;

const leg = (
  side: 'DEBIT' | 'CREDIT',
  target: string,
  amountSource: string,
  fields: Partial<FakeRuleLeg> = {},
): FakeRuleLeg => {
  const isRole = ACCOUNT_ROLE_NAMES.includes(target);
  return {
    side,
    accountId: isRole ? null : glAccountIdForCode(target),
    accountRole: isRole ? target : null,
    amountSource,
    percentage: '100',
    isResidual: false,
    isRounding: false,
    settlesAtCarrying: false,
    narrative: null,
    ...fields,
  };
};

interface VersionSeed {
  status: string;
  from: string;
  to?: string;
  author: Member;
  description?: string;
  reason?: string;
  legs: FakeRuleLeg[];
}
type RuleSeed = readonly [
  code: string,
  name: string,
  selector: readonly [event: string, product: string | null, currency: string | null],
  versions: readonly VersionSeed[],
];

function ruleSeeds(): readonly RuleSeed[] {
  const deposit = [leg('DEBIT', '1000-2.2', 'DEPOSIT'), leg('CREDIT', '2000-1.1', 'DEPOSIT')];
  const transfer = [leg('DEBIT', '1000-1.2', 'AMOUNT'), leg('CREDIT', '1000-2.2', 'AMOUNT')];
  return [
    [
      'DEPOSIT',
      'Cash deposit',
      ['SAVINGS_DEPOSIT', null, null],
      [
        {
          status: 'SUPERSEDED',
          from: '2026-01-01',
          to: '2026-06-30',
          author: 'accountant',
          legs: transfer,
        },
        { status: 'ACTIVE', from: '2026-07-01', author: 'accountant', legs: deposit },
        {
          status: 'PENDING_APPROVAL',
          from: '2027-01-01',
          author: 'accountant',
          description: 'Use the mapping set from the new year',
          legs: [leg('DEBIT', 'CASH', 'DEPOSIT'), leg('CREDIT', 'MEMBER_DEPOSITS', 'DEPOSIT')],
        },
      ],
    ],
    [
      'FEE',
      'Membership fee',
      ['MEMBERSHIP_FEE', null, 'KES'],
      [
        {
          status: 'ACTIVE',
          from: '2026-12-01',
          author: 'accountant',
          legs: [leg('DEBIT', '1000-2.2', 'FEE'), leg('CREDIT', '4000-2.2', 'FEE')],
        },
        {
          status: 'PENDING_APPROVAL',
          from: '2026-11-01',
          author: 'accountant',
          legs: [leg('DEBIT', '1000-1.2', 'FEE'), leg('CREDIT', '4000-2.2', 'FEE')],
        },
      ],
    ],
    [
      'FX-SALE',
      'Sale of US dollars',
      ['FX_SALE', null, null],
      [
        {
          status: 'ACTIVE',
          from: '2026-01-01',
          author: 'accountant',
          legs: [
            leg('DEBIT', '1000-2.2', 'KES_RECEIVED'),
            leg('CREDIT', '1000-3.2', 'USD_SOLD', {
              settlesAtCarrying: true,
              narrative: 'Dollars sold',
            }),
          ],
        },
      ],
    ],
    [
      'LOAN-DISBURSEMENT',
      'Loan paid out, less the fee',
      ['LOAN_DISBURSEMENT', 'LOAN', 'KES'],
      [
        {
          status: 'DRAFT',
          from: '2026-10-01',
          author: 'accountant',
          reason: 'Give the fee leg a narrative',
          legs: [
            leg('DEBIT', '1000-1.1', 'PRINCIPAL'),
            leg('CREDIT', '4000-2.2', 'PRINCIPAL', { percentage: '2.5' }),
            leg('CREDIT', '1000-2.2', 'PRINCIPAL', { isResidual: true }),
          ],
        },
      ],
    ],
    [
      'LOAN-REPAYMENT',
      'Loan repayment',
      ['LOAN_REPAYMENT', 'LOAN', null],
      [
        {
          status: 'DRAFT',
          from: '2026-10-01',
          author: 'allRoles',
          legs: [leg('DEBIT', '1000-2.2', 'PAID')],
        },
      ],
    ],
    [
      'SHARE-PURCHASE',
      'Shares bought in cash',
      ['SHARE_PURCHASE', null, null],
      [
        {
          status: 'PENDING_APPROVAL',
          from: '2026-10-01',
          author: 'allRoles',
          legs: [leg('DEBIT', 'CASH', 'SHARES'), leg('CREDIT', 'SHARE_CAPITAL', 'SHARES')],
        },
      ],
    ],
    ...[1, 2, 3, 4, 5].map((n): RuleSeed => [
      `TRANSFER-${String(n)}`,
      `Internal transfer ${String(n)}`,
      [`INTERNAL_TRANSFER_${String(n)}`, null, null],
      [{ status: 'ACTIVE', from: '2026-01-01', author: 'accountant', legs: transfer }],
    ]),
    [
      'WITHDRAWAL',
      'Cash withdrawal',
      ['SAVINGS_WITHDRAWAL', null, null],
      [
        {
          status: 'RETIRED',
          from: '2026-01-01',
          to: '2026-08-31',
          author: 'accountant',
          reason: 'Withdrawals now post from the branch till',
          legs: [leg('DEBIT', '2000-1.1', 'WITHDRAWN'), leg('CREDIT', '1000-2.2', 'WITHDRAWN')],
        },
      ],
    ],
  ];
}

const APPROVED_STATUSES: readonly string[] = ['ACTIVE', 'SUPERSEDED', 'RETIRED'];
const isApproved = (version: FakeRuleVersion) => APPROVED_STATUSES.includes(version.status);

function seed(): { rules: FakePostingRule[]; versions: FakeRuleVersion[] } {
  const member = (key: Member) => ACCOUNTING_SCENARIO_IDS.members[key].user;
  const rules: FakePostingRule[] = [];
  const versions: FakeRuleVersion[] = [];
  ruleSeeds().forEach(([code, name, [eventCode, productClass, currencyCode], own], index) => {
    const id = postingRuleSeedId(index + 1);
    rules.push({ id, code, name, description: null, eventCode, productClass, currencyCode });
    own.forEach((version, at) => {
      const approved = APPROVED_STATUSES.includes(version.status);
      versions.push({
        id: ruleVersionSeedId(index + 1, at + 1),
        ruleId: id,
        number: at + 1,
        status: version.status,
        effectiveFrom: version.from,
        effectiveTo: version.to ?? null,
        description: version.description ?? null,
        statusReason:
          version.status === 'SUPERSEDED'
            ? `Superseded by version ${String(at + 2)}`
            : (version.reason ?? null),
        rowVersion: version.status === 'DRAFT' ? 0 : approved ? 2 : 1,
        createdBy: member(version.author),
        submittedBy: version.status === 'DRAFT' ? null : member(version.author),
        approvedBy: approved ? member('approver') : null,
        legs: version.legs,
      });
    });
  });
  return { rules, versions };
}

/** The run's rules and versions, seeded on first use. */
export function rulesOf(state: RunState) {
  state.postingRules ??= seed();
  return state.postingRules;
}

const ruleWire = (rule: FakePostingRule) => ({
  id: rule.id,
  code: rule.code,
  name: rule.name,
  description: rule.description,
  selector: {
    event_code: rule.eventCode,
    product_class: rule.productClass,
    currency_code: rule.currencyCode,
  },
  row_version: 0,
});

const summaryWire = (version: FakeRuleVersion) => ({
  id: version.id,
  rule_id: version.ruleId,
  version_number: version.number,
  status: version.status,
  effective_from: wireOfIso(version.effectiveFrom),
  effective_to: version.effectiveTo === null ? null : wireOfIso(version.effectiveTo),
  description: version.description,
  status_reason: version.statusReason,
  row_version: version.rowVersion,
});

const plainShare = (value: string) =>
  value.includes('.') ? value.replace(/0+$/, '').replace(/\.$/, '') : value;

const versionWire = (version: FakeRuleVersion) => ({
  ...summaryWire(version),
  legs: version.legs.map((item, index) => ({
    leg_number: index + 1,
    side: item.side,
    account_resolution: item.accountRole === null ? 'FIXED_ACCOUNT' : 'ROLE',
    account_id: item.accountId,
    account_role: item.accountRole,
    amount_source: item.amountSource,
    amount_percentage: plainShare(item.percentage),
    is_residual: item.isResidual,
    is_rounding: item.isRounding,
    settles_at_carrying: item.settlesAtCarrying,
    narrative: item.narrative,
  })),
});

// --- Refusals and body checks -------------------------------------------------------------------

const refuse = (status: number, code: string, detail: string) =>
  problem(status, `accounting.${code}`, detail);
const invalidJson = () => problem(400, 'invalid_json', 'Malformed request body.');
const violation = (field: string, code: string, message: string): Violation => ({
  field,
  code,
  message,
});
const validationFailed = (detail: string, violations?: Violation[]) =>
  problem(400, 'validation_failed', detail, violations);
const legsInvalid = (detail: string) => refuse(422, 'posting_rule_legs_invalid', detail);

const EVENT_CODE = /^[A-Z][A-Z0-9_]{0,63}$/;
const REASON_MAX = 500;

/** An optional string: absent or null is null; blank is null too, as the platform stores it. */
function text(
  body: Record<string, unknown>,
  key: string,
  field: string,
  max: number,
  pattern?: RegExp,
): string | null {
  const value = body[key];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw invalidJson();
  if (value.length > max) {
    throw validationFailed('Validation failed.', [
      violation(field, 'Size', `size must be at most ${String(max)}`),
    ]);
  }
  if (pattern && !pattern.test(value)) {
    throw validationFailed('Validation failed.', [violation(field, 'Pattern', 'is not valid')]);
  }
  return value.trim() === '' ? null : value.trim();
}

function required(value: string | null, field: string): string {
  if (value === null) {
    throw validationFailed('Validation failed.', [
      violation(field, 'NotBlank', 'must not be blank'),
    ]);
  }
  return value;
}

function flag(body: Record<string, unknown>, key: string): boolean {
  const value = body[key];
  if (value === undefined || value === null) return false;
  if (typeof value !== 'boolean') throw invalidJson();
  return value;
}

function dateOf(value: unknown): string {
  const iso = typeof value === 'string' ? isoOfWire(value) : null;
  if (iso === null) throw invalidJson();
  return iso;
}

const LEG_KEYS = [
  'side',
  'account_id',
  'account_role',
  'amount_source',
  'amount_percentage',
  'is_residual',
  'narrative',
  'rounding',
  'settles_at_carrying',
];

/** `PostingRuleRequestMapping`: 1 to 50 legs and the combinations it refuses at once. */
function legsOf(value: unknown): FakeRuleLeg[] {
  if (!Array.isArray(value)) throw invalidJson();
  if (value.length < 1 || value.length > 50) {
    throw validationFailed('Validation failed.', [
      violation('legs', 'Size', 'size must be between 1 and 50'),
    ]);
  }
  const legs = value.map((item: unknown, index): FakeRuleLeg => {
    const body = objectBody(item, LEG_KEYS);
    const at = `legs[${String(index)}]`;
    const { side, account_role: role, account_id: account } = body;
    if (side !== undefined && side !== null && side !== 'DEBIT' && side !== 'CREDIT') {
      throw invalidJson();
    }
    if (role !== undefined && role !== null) {
      if (typeof role !== 'string' || !ACCOUNT_ROLE_NAMES.includes(role)) throw invalidJson();
    }
    if (account !== undefined && account !== null) {
      if (typeof account !== 'string' || !UUID.test(account)) throw invalidJson();
    }
    const amountSource = text(body, 'amount_source', `${at}.amount_source`, 64, EVENT_CODE);
    const share = text(
      body,
      'amount_percentage',
      `${at}.amount_percentage`,
      10,
      /^\d{1,3}(\.\d{1,6})?$/,
    );
    const narrative = text(body, 'narrative', `${at}.narrative`, 200);
    const isRounding = flag(body, 'rounding');
    const isResidual = flag(body, 'is_residual');
    const settlesAtCarrying = flag(body, 'settles_at_carrying');
    if (isRounding && (side || amountSource || share || isResidual || settlesAtCarrying || role)) {
      throw legsInvalid('A rounding leg names its account only.');
    }
    if ((typeof role === 'string') === (typeof account === 'string')) {
      throw validationFailed('account_id or account_role is required, not both.');
    }
    if (!isRounding && (!side || !amountSource)) {
      throw validationFailed(
        'side and amount_source are required unless the leg is a rounding leg.',
      );
    }
    if (share !== null && (/^0+(\.0+)?$/.test(share) || Number(share) > 100)) {
      throw validationFailed('amount_percentage must be greater than 0 and at most 100.');
    }
    return {
      side: side ?? null,
      accountId: typeof account === 'string' ? account.toLowerCase() : null,
      accountRole: typeof role === 'string' ? role : null,
      amountSource,
      percentage: share ?? '100',
      isResidual,
      isRounding,
      settlesAtCarrying,
      narrative,
    };
  });
  const residuals = legs
    .filter((item) => item.isResidual)
    .map((item) => `${String(item.amountSource)} ${String(item.side)}`);
  if (
    legs.filter((item) => item.isRounding).length > 1 ||
    new Set(residuals).size !== residuals.length
  ) {
    throw legsInvalid('A version has one rounding leg, and one residual per fact and side.');
  }
  return legs;
}

function factsOf(value: unknown): Fact[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) throw invalidJson();
  if (value.length > 50) throw validationFailed('Validation failed.');
  return value.map((item: unknown, index): Fact => {
    const body = objectBody(item, [
      'code',
      'amount',
      'currency_code',
      'position_reference',
      'functional_per_unit_rate',
      'branch_id',
    ]);
    const at = (field: string) => `facts[${String(index)}].${field}`;
    if (typeof body.position_reference === 'string' && body.position_reference.trim() === '') {
      throw refuse(422, 'subledger_reference_invalid', 'A reference is 1 to 200 characters.');
    }
    return {
      code: required(text(body, 'code', at('code'), 64, EVENT_CODE), at('code')),
      amount: required(
        text(body, 'amount', at('amount'), 25, /^-?\d{1,17}(\.\d{1,6})?$/),
        at('amount'),
      ),
      currencyCode: required(
        text(body, 'currency_code', at('currency_code'), 3, /^[A-Z]{3}$/),
        at('currency_code'),
      ),
      positionReference: text(body, 'position_reference', at('position_reference'), 200),
      rate: text(
        body,
        'functional_per_unit_rate',
        at('functional_per_unit_rate'),
        21,
        /^\d{1,10}(\.\d{1,10})?$/,
      ),
      branchId: typeof body.branch_id === 'string' ? body.branch_id : null,
    };
  });
}

function mappingSetId(body: Record<string, unknown>): string | null {
  const id = body.mapping_set_id;
  if (id === undefined || id === null) return null;
  if (typeof id !== 'string' || !UUID.test(id)) throw invalidJson();
  return id.toLowerCase();
}

// --- Lookups and rules --------------------------------------------------------------------------

function ruleAccess(context: RouteContext, codes: readonly string[]): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  requireAuthority(access, codes);
  return access;
}

function idParam(context: RouteContext, name: string): string {
  const id = context.params[name] ?? '';
  if (!UUID.test(id)) throw problem(400, 'invalid_parameter', 'The id is not valid.');
  return id.toLowerCase();
}

function ruleOr404(state: RunState, id: string): FakePostingRule {
  const rule = rulesOf(state).rules.find((candidate) => candidate.id === id);
  if (!rule) throw refuse(404, 'posting_rule_not_found', 'Posting rule not found.');
  return rule;
}

function versionOr404(state: RunState, id: string): FakeRuleVersion {
  const version = rulesOf(state).versions.find((candidate) => candidate.id === id);
  if (!version) throw refuse(404, 'posting_rule_version_not_found', 'Version not found.');
  return version;
}

const accountOf = (state: RunState) => (id: string) =>
  chartOf(state).find((account) => account.id === id);

function requireAccounts(state: RunState, legs: readonly FakeRuleLeg[]): void {
  for (const item of legs) {
    if (item.accountId === null) continue;
    const refusal = accountRefusal(accountOf(state)(item.accountId));
    if (refusal !== null) throw refuse(422, refusal, 'A leg names an account it cannot use.');
  }
}

const hasRealised = (state: RunState) =>
  chartOf(state).some(
    (account) => account.designation === 'FX_REALISED' && account.status === 'ACTIVE',
  );

const requireCurrencies = (state: RunState, legs: readonly FakeRuleLeg[]) => {
  requireExchangeShape(legs, accountOf(state), GREENFIELD_FUNCTIONAL_CURRENCY, hasRealised(state));
};

/** The legs with their roles replaced through an approved mapping set; `null` when a role is named
 * and no set is. The set is checked even when no leg names a role. */
function resolveRoles(
  state: RunState,
  legs: readonly FakeRuleLeg[],
  setId: string | null,
): FakeRuleLeg[] | null {
  const roles = legs.flatMap((item) => item.accountRole ?? []);
  if (setId === null) return roles.length > 0 ? null : [...legs];
  const set = mappingSetsOf(state).find((candidate) => candidate.id === setId);
  if (!set) throw refuse(404, 'mapping_set_not_found', 'Mapping set not found.');
  if (set.status !== 'APPROVED') {
    throw refuse(409, 'mapping_set_not_approved', 'The mapping set is not approved.');
  }
  const missing = roles.filter((role) => set.mappings[role] === undefined);
  if (missing.length > 0) {
    throw refuse(
      422,
      'mapping_role_missing',
      `The mapping set maps none of: ${missing.join(', ')}.`,
    );
  }
  return legs.map((item) => ({
    ...item,
    accountId:
      item.accountRole === null ? item.accountId : (set.mappings[item.accountRole] ?? null),
  }));
}

function requireStatus(version: FakeRuleVersion, status: string): void {
  if (version.status !== status) {
    throw refuse(
      409,
      'posting_rule_transition_not_allowed',
      'The version does not allow this in its current status.',
    );
  }
}

const notTheMaker = () =>
  refuse(403, 'posting_rule_not_the_maker', 'Only the author may amend or submit it.');
const selfApproval = (detail: string) => refuse(403, 'posting_rule_self_approval', detail);
const windowInvalid = (status: number, detail: string) =>
  refuse(status, 'posting_rule_window_invalid', detail);

function businessDate(access: AccessContext): string {
  const today = businessDateIsoOf(access.state, access.organisation.id);
  if (today === null) {
    throw refuse(409, 'business_date_unavailable', 'The organisation has no business date.');
  }
  return today;
}

const dayBefore = (iso: string): string =>
  new Date(Date.parse(`${iso}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

const specificity = (rule: FakePostingRule): number =>
  Number(rule.productClass !== null) + Number(rule.currencyCode !== null);
const overlaps = (a: string | null, b: string | null): boolean =>
  a === null || b === null || a === b;

/** The dates and rivals of an approval (`PostingRuleGovernance`); returns the version it closes. */
function requireWindow(access: AccessContext, version: FakeRuleVersion): FakeRuleVersion | null {
  const { rules, versions } = rulesOf(access.state);
  const rule = ruleOr404(access.state, version.ruleId);
  const others = rules.filter(
    (candidate) => candidate.id !== rule.id && candidate.eventCode === rule.eventCode,
  );
  const approvedOf = (ruleId: string) =>
    versions.filter((candidate) => candidate.ruleId === ruleId && isApproved(candidate));
  const reaches = (candidate: FakeRuleVersion) =>
    candidate.effectiveTo === null || candidate.effectiveTo >= version.effectiveFrom;
  const rival = others.find(
    (candidate) =>
      specificity(candidate) === specificity(rule) &&
      overlaps(candidate.productClass, rule.productClass) &&
      overlaps(candidate.currencyCode, rule.currencyCode) &&
      approvedOf(candidate.id).some(reaches),
  );
  if (rival) {
    throw refuse(409, 'posting_rule_selector_overlap', `Rule '${rival.code}' matches the same.`);
  }
  const overlapped = approvedOf(rule.id).filter(reaches);
  if (overlapped.length === 0) {
    const governed = others.flatMap((candidate) => approvedOf(candidate.id));
    if (governed.length > 0) {
      const yesterday = dayBefore(businessDate(access));
      const reassigned = governed.some(
        (candidate) => candidate.effectiveFrom <= yesterday && reaches(candidate),
      );
      if (version.effectiveFrom <= yesterday && reassigned) {
        throw windowInvalid(422, 'Another rule has already governed those dates.');
      }
    }
    return null;
  }
  const [head] = overlapped;
  if (overlapped.length > 1 || head?.effectiveTo !== null) {
    throw windowInvalid(409, 'It would overlap a version the rule has already governed.');
  }
  if (head.effectiveFrom >= version.effectiveFrom) {
    throw windowInvalid(409, 'A successor must take effect after the current version began.');
  }
  if (version.effectiveFrom <= businessDate(access)) {
    throw windowInvalid(422, 'A successor must take effect after the current business date.');
  }
  return head;
}

function move(version: FakeRuleVersion, status: string, reason: string | null): void {
  version.status = status;
  version.statusReason = reason;
  version.rowVersion += 1;
}

/** The one rule and version that answer the event on the date (`PostingRuleResolver`): the rule with
 * the most dimensions set wins, and two as specific are a tie. */
function governing(
  state: RunState,
  event: string,
  product: string | null,
  currency: string,
  on: string,
): FakeRuleVersion {
  const { rules, versions } = rulesOf(state);
  const answers = rules
    .filter(
      (rule) =>
        rule.eventCode === event &&
        (rule.productClass === null || rule.productClass === product) &&
        (rule.currencyCode === null || rule.currencyCode === currency),
    )
    .flatMap((rule) => {
      const version = versions.find(
        (candidate) =>
          candidate.ruleId === rule.id &&
          isApproved(candidate) &&
          candidate.effectiveFrom <= on &&
          (candidate.effectiveTo === null || candidate.effectiveTo >= on),
      );
      return version ? [{ version, rank: specificity(rule) }] : [];
    })
    .sort((a, b) => b.rank - a.rank);
  const [best, next] = answers;
  if (!best) throw refuse(422, 'posting_rule_not_found', 'No posting rule answers the event.');
  if (next?.rank === best.rank) {
    throw refuse(409, 'posting_rule_ambiguous', 'Two posting rules answer the event.');
  }
  return best.version;
}

/** The one currency the facts share, or the functional currency when they are mixed. */
function factsCurrency(facts: readonly Fact[]): string {
  const currencies = [...new Set(facts.map((fact) => fact.currencyCode))];
  return currencies.length === 1 && currencies[0] ? currencies[0] : GREENFIELD_FUNCTIONAL_CURRENCY;
}

function modeOf(body: Record<string, unknown>, byDefault: string): string {
  const mode = body.mode ?? byDefault;
  if (mode !== 'STRICT' && mode !== 'REPORT_PROBLEM') throw invalidJson();
  return mode;
}

/** What a version would post. Role legs with no set give no legs, only the problem. */
function trial(
  state: RunState,
  version: FakeRuleVersion,
  facts: readonly Fact[],
  setId: string | null,
  mode: string,
): Simulation {
  requireShape(version.legs);
  const resolved = resolveRoles(state, version.legs, setId);
  if (resolved !== null && setId !== null) requireCurrencies(state, resolved);
  const result: Simulation =
    resolved === null
      ? {
          legs: [],
          problem: {
            code: 'accounting.mapping_set_required',
            detail: 'A version with role legs is previewed through a mapping set.',
          },
        }
      : simulate(resolved, facts, accountOf(state), GREENFIELD_FUNCTIONAL_CURRENCY);
  if (result.problem && mode === 'STRICT') {
    throw problem(422, result.problem.code, result.problem.detail);
  }
  return result;
}

/** `facts` on a preview or a dry run: 1 to 50. */
function requiredFacts(body: Record<string, unknown>): Fact[] {
  const facts = factsOf(body.facts);
  if (facts.length === 0) {
    throw validationFailed('Validation failed.', [
      violation('facts', 'Size', 'size must be between 1 and 50'),
    ]);
  }
  return facts;
}

const RULES = '/api/v1/accounting/posting-rules';
const VERSIONS = '/api/v1/accounting/posting-rule-versions';
const VIEW = 'posting_rule.view';
const UPDATE = 'posting_rule.update';
const SUBMIT = 'posting_rule.submit';
const APPROVE = 'posting_rule.approve';

interface Move {
  verb: string;
  codes: readonly string[];
  reason: 'required' | 'optional';
  keys?: readonly string[];
  /** Runs before the lookup, after the reason. */
  before?: (body: Record<string, unknown>) => void;
  act: (
    access: AccessContext,
    version: FakeRuleVersion,
    reason: string | null,
    body: Record<string, unknown>,
  ) => void;
}

/** The status each move starts from: any other is refused as that, before the version is compared. */
const MOVES_FROM: Partial<Record<string, string>> = {
  approve: 'PENDING_APPROVAL',
  reject: 'PENDING_APPROVAL',
  cancel: 'DRAFT',
  retire: 'ACTIVE',
};

const stale = () => refuse(409, 'posting_rule_version_stale', 'The version has changed.');

/** Approve, reject, cancel and retire: the permission, then the reason, then the version. */
function transition({ verb, codes, reason: need, keys = [], before, act }: Move): Route {
  return route('POST', `${VERSIONS}/:version_id/${verb}`, async (context) => {
    const access = ruleAccess(context, codes);
    const id = idParam(context, 'version_id');
    const raw = await readBody(context.req);
    const body = raw === undefined ? {} : objectBody(raw, ['reason', 'row_version', ...keys]);
    const read = readVersionField(body);
    if (!codes.some((code) => access.tenantPermissions.has(code))) {
      requirePermission(access, codes[0] ?? VIEW);
    }
    const reason = text(body, 'reason', 'reason', Number.MAX_SAFE_INTEGER);
    if (reason === null && need === 'required') {
      throw refuse(422, 'posting_rule_reason_required', 'A reason is required.');
    }
    if (Array.from(reason ?? '').length > REASON_MAX) {
      throw refuse(422, 'reason_too_long', 'The reason is too long.');
    }
    before?.(body);
    sendIdempotent(context, body, () => {
      const version = versionOr404(context.state, id);
      if (read !== null && version.status === MOVES_FROM[verb] && version.rowVersion !== read) {
        throw stale();
      }
      act(access, version, reason, body);
      audit(access, version, verb);
      return versionWire(version);
    });
  });
}

function audit(access: AccessContext, version: FakeRuleVersion, verb: string): void {
  recordAuditEvent(access.state, access, {
    entityType: 'POSTING_RULE_VERSION',
    entityId: version.id,
    action: `posting_rule.${verb}`,
    reason: null,
  });
}

export const postingRuleRoutes: readonly Route[] = [
  route('GET', RULES, (context) => {
    const access = ruleAccess(context, [VIEW]);
    const event = context.query.get('event_code') ?? '';
    if (event !== '' && !EVENT_CODE.test(event)) {
      throw problem(400, 'invalid_parameter', 'Invalid event_code.');
    }
    requirePermission(access, VIEW);
    const rules = rulesOf(context.state)
      .rules.filter((rule) => event === '' || rule.eventCode === event)
      .sort((a, b) => (a.code < b.code ? -1 : 1));
    const page = keysetPage(rules, context.query, 25, { cursorWhenFull: true });
    sendJson(context.res, 200, { ...page, items: page.items.map(ruleWire) });
  }),

  route('GET', `${RULES}/:rule_id`, (context) => {
    const access = ruleAccess(context, [VIEW]);
    const id = idParam(context, 'rule_id');
    requirePermission(access, VIEW);
    sendJson(context.res, 200, ruleWire(ruleOr404(context.state, id)));
  }),

  route('GET', `${RULES}/:rule_id/versions`, (context) => {
    const access = ruleAccess(context, [VIEW]);
    const id = idParam(context, 'rule_id');
    requirePermission(access, VIEW);
    const rule = ruleOr404(context.state, id);
    const versions = rulesOf(context.state)
      .versions.filter((version) => version.ruleId === rule.id)
      .sort((a, b) => b.number - a.number);
    const page = keysetPage(versions, context.query, 25, { cursorWhenFull: true });
    sendJson(context.res, 200, { ...page, items: page.items.map(summaryWire) });
  }),

  route('POST', RULES, async (context) => {
    const access = ruleAccess(context, ['posting_rule.create']);
    const body = objectBody(await readBody(context.req), [
      'code',
      'name',
      'description',
      'selector',
    ]);
    const selector = objectBody(body.selector, ['event_code', 'product_class', 'currency_code']);
    const rule: FakePostingRule = {
      id: randomUUID(),
      code: required(text(body, 'code', 'code', 64, /^[A-Za-z0-9._-]{1,64}$/), 'code'),
      name: required(text(body, 'name', 'name', 200), 'name'),
      description: text(body, 'description', 'description', 1000),
      eventCode: required(
        text(selector, 'event_code', 'selector.event_code', 64, EVENT_CODE),
        'selector.event_code',
      ),
      productClass: text(
        selector,
        'product_class',
        'selector.product_class',
        64,
        /^[A-Z][A-Z0-9_:.-]{0,63}$/,
      ),
      currencyCode: text(selector, 'currency_code', 'selector.currency_code', 3, /^[A-Z]{3}$/),
    };
    requirePermission(access, 'posting_rule.create');
    sendIdempotent(
      context,
      body,
      () => {
        const { rules } = rulesOf(context.state);
        const taken = rules.some(
          (other) =>
            other.code === rule.code ||
            (other.eventCode === rule.eventCode &&
              other.productClass === rule.productClass &&
              other.currencyCode === rule.currencyCode),
        );
        if (taken) throw refuse(409, 'posting_rule_duplicate', 'The rule already exists.');
        rules.push(rule);
        context.res.setHeader('Location', `${RULES}/${rule.id}`);
        return ruleWire(rule);
      },
      201,
    );
  }),

  route('POST', `${RULES}/dry-run`, async (context) => {
    const access = ruleAccess(context, [VIEW]);
    const body = objectBody(await readBody(context.req), [
      'event_code',
      'product_class',
      'posting_date',
      'facts',
      'mode',
      'mapping_set_id',
    ]);
    const event = required(text(body, 'event_code', 'event_code', 64, EVENT_CODE), 'event_code');
    const product = text(body, 'product_class', 'product_class', 64, /^[A-Z][A-Z0-9_:.-]{0,63}$/);
    const on = dateOf(body.posting_date);
    const facts = requiredFacts(body);
    const mode = modeOf(body, 'STRICT');
    const setId = mappingSetId(body);
    requirePermission(access, VIEW);
    sendIdempotent(context, body, () => {
      // The set must exist before a rule is looked for; its status is checked when it is used.
      if (setId !== null && !mappingSetsOf(context.state).some((set) => set.id === setId)) {
        throw refuse(404, 'mapping_set_not_found', 'Mapping set not found.');
      }
      const version = governing(context.state, event, product, factsCurrency(facts), on);
      return {
        posting_rule_version_id: version.id,
        ...trial(context.state, version, facts, setId, mode),
      };
    });
  }),

  route('POST', `${VERSIONS}/:version_id/preview`, async (context) => {
    const access = ruleAccess(context, [VIEW]);
    const id = idParam(context, 'version_id');
    const body = objectBody(await readBody(context.req), ['facts', 'mode', 'mapping_set_id']);
    const facts = requiredFacts(body);
    const mode = modeOf(body, 'REPORT_PROBLEM');
    const setId = mappingSetId(body);
    requirePermission(access, VIEW);
    sendIdempotent(context, body, () => {
      const version = versionOr404(context.state, id);
      const rule = ruleOr404(context.state, version.ruleId);
      return {
        version: summaryWire(version),
        rule: ruleWire(rule),
        functional_currency: GREENFIELD_FUNCTIONAL_CURRENCY,
        selector_matches_facts_currency:
          rule.currencyCode === null || rule.currencyCode === factsCurrency(facts),
        ...trial(context.state, version, facts, setId, mode),
      };
    });
  }),

  route('POST', `${RULES}/:rule_id/versions`, async (context) => {
    const access = ruleAccess(context, [UPDATE]);
    const ruleId = idParam(context, 'rule_id');
    const body = objectBody(await readBody(context.req), ['effective_from', 'description', 'legs']);
    const effectiveFrom = dateOf(body.effective_from);
    const description = text(body, 'description', 'description', 1000);
    const legs = legsOf(body.legs);
    requirePermission(access, UPDATE);
    sendIdempotent(
      context,
      body,
      () => {
        const rule = ruleOr404(context.state, ruleId);
        const { versions } = rulesOf(context.state);
        const own = versions.filter((version) => version.ruleId === rule.id);
        if (own.some((version) => ['DRAFT', 'PENDING_APPROVAL'].includes(version.status))) {
          throw refuse(409, 'posting_rule_version_in_progress', 'A version is in progress.');
        }
        requireAccounts(context.state, legs);
        const created: FakeRuleVersion = {
          id: randomUUID(),
          ruleId: rule.id,
          number: own.length + 1,
          status: 'DRAFT',
          effectiveFrom,
          effectiveTo: null,
          description,
          statusReason: null,
          rowVersion: 0,
          createdBy: access.claims.userId,
          submittedBy: null,
          approvedBy: null,
          legs,
        };
        versions.push(created);
        audit(access, created, 'create_version');
        context.res.setHeader('Location', `${VERSIONS}/${created.id}`);
        return versionWire(created);
      },
      201,
    );
  }),

  route('GET', `${VERSIONS}/:version_id`, (context) => {
    const access = ruleAccess(context, [VIEW]);
    const id = idParam(context, 'version_id');
    requirePermission(access, VIEW);
    const version = versionOr404(context.state, id);
    sendJson(context.res, 200, versionWire(version));
  }),

  route('PATCH', `${VERSIONS}/:version_id`, async (context) => {
    const access = ruleAccess(context, [UPDATE]);
    const id = idParam(context, 'version_id');
    const body = objectBody(await readBody(context.req), [
      'row_version',
      'effective_from',
      'description',
      'legs',
    ]);
    const expected = body.row_version;
    if (typeof expected !== 'number' || !Number.isInteger(expected) || expected < 0) {
      throw validationFailed('Validation failed.', [
        violation('row_version', 'NotNull', 'is required'),
      ]);
    }
    if (Object.keys(body).length === 1) {
      throw validationFailed('At least one field is required.');
    }
    if (body.effective_from === null || body.legs === null) {
      throw validationFailed('The first day and the legs cannot be cleared.');
    }
    const effectiveFrom = body.effective_from === undefined ? null : dateOf(body.effective_from);
    const description = text(body, 'description', 'description', 1000);
    const legs = body.legs === undefined ? null : legsOf(body.legs);
    requirePermission(access, UPDATE);
    sendIdempotent(context, body, () => {
      const version = versionOr404(context.state, id);
      if (version.createdBy !== access.claims.userId) throw notTheMaker();
      if (version.status !== 'DRAFT') {
        throw refuse(409, 'posting_rule_version_not_editable', 'The version is not a draft.');
      }
      if (version.rowVersion !== expected) {
        throw stale();
      }
      if (legs !== null) {
        requireAccounts(context.state, legs);
        version.legs = legs;
      }
      if (effectiveFrom !== null) version.effectiveFrom = effectiveFrom;
      if ('description' in body) version.description = description;
      version.rowVersion += 1;
      return versionWire(version);
    });
  }),

  route('POST', `${VERSIONS}/:version_id/submit`, async (context) => {
    const access = ruleAccess(context, [SUBMIT]);
    const id = idParam(context, 'version_id');
    const raw = await readBody(context.req);
    const body =
      raw === undefined ? {} : objectBody(raw, ['row_version', 'preview_facts', 'mapping_set_id']);
    const read = readVersionField(body);
    const facts = factsOf(body.preview_facts);
    const setId = mappingSetId(body);
    requirePermission(access, SUBMIT);
    sendIdempotent(context, body, () => {
      const version = versionOr404(context.state, id);
      requireStatus(version, 'DRAFT');
      if (version.createdBy !== access.claims.userId) throw notTheMaker();
      if (read !== null && version.rowVersion !== read) throw stale();
      requireShape(version.legs);
      requireAccounts(context.state, version.legs);
      requireCurrencies(context.state, version.legs);
      if (facts.length === 0) {
        throw refuse(422, 'posting_rule_preview_required', 'Sample facts are required.');
      }
      const resolved = resolveRoles(context.state, version.legs, setId);
      if (resolved !== null) requireCurrencies(context.state, resolved);
      const { problem: defect } = simulate(
        resolved ?? version.legs,
        facts,
        accountOf(context.state),
        GREENFIELD_FUNCTIONAL_CURRENCY,
        // With roles and no set only the arithmetic is checked.
        resolved === null,
      );
      if (defect) throw problem(422, defect.code, defect.detail);
      move(version, 'PENDING_APPROVAL', null);
      version.submittedBy = access.claims.userId;
      audit(access, version, 'submit');
      return versionWire(version);
    });
  }),

  transition({
    verb: 'approve',
    codes: [APPROVE],
    reason: 'optional',
    act: (access, version, reason) => {
      requireStatus(version, 'PENDING_APPROVAL');
      const actor = access.claims.userId;
      if (version.submittedBy === actor) throw selfApproval('The submitter cannot approve it.');
      if (version.createdBy === actor) throw selfApproval('The author cannot approve it.');
      requireShape(version.legs);
      requireAccounts(access.state, version.legs);
      requireCurrencies(access.state, version.legs);
      const roles = version.legs.flatMap((item) => item.accountRole ?? []);
      for (const set of mappingSetsOf(access.state)) {
        const covers = roles.every((role) => set.mappings[role] !== undefined);
        if (roles.length === 0 || set.status !== 'APPROVED' || !covers) continue;
        try {
          const resolved = resolveRoles(access.state, version.legs, set.id);
          if (resolved !== null) requireCurrencies(access.state, resolved);
        } catch {
          throw refuse(409, 'mapping_set_shape_conflict', `Mapping set ${set.code} conflicts.`);
        }
      }
      const head = requireWindow(access, version);
      if (head) {
        move(head, 'SUPERSEDED', `Superseded by version ${String(version.number)}`);
        head.effectiveTo = dayBefore(version.effectiveFrom);
      }
      move(version, 'ACTIVE', reason);
      version.approvedBy = actor;
    },
  }),

  // No second-person check here: an author who may approve can return their own version (§3.1).
  transition({
    verb: 'reject',
    codes: [APPROVE],
    reason: 'required',
    act: (_access, version, reason) => {
      requireStatus(version, 'PENDING_APPROVAL');
      move(version, 'DRAFT', reason);
      version.submittedBy = null;
    },
  }),

  transition({
    verb: 'cancel',
    codes: [UPDATE, APPROVE],
    reason: 'required',
    act: (access, version, reason) => {
      requireStatus(version, 'DRAFT');
      requirePermission(access, version.createdBy === access.claims.userId ? UPDATE : APPROVE);
      move(version, 'CANCELLED', reason);
    },
  }),

  transition({
    verb: 'retire',
    codes: [APPROVE],
    reason: 'required',
    keys: ['effective_to'],
    before: (body) => {
      if (body.effective_to === undefined || body.effective_to === null) {
        throw refuse(422, 'posting_rule_effective_to_required', 'The last day is required.');
      }
    },
    act: (access, version, reason, body) => {
      const lastDay = dateOf(body.effective_to);
      requireStatus(version, 'ACTIVE');
      if (version.approvedBy === access.claims.userId) {
        throw selfApproval('The actor who activated a version cannot retire it.');
      }
      if (lastDay < version.effectiveFrom || lastDay < businessDate(access)) {
        throw windowInvalid(422, 'The last day is before the start or the business date.');
      }
      move(version, 'RETIRED', reason);
      version.effectiveTo = lastDay;
    },
  }),
];
