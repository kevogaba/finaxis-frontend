import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import { objectBody, pageOf, problem, readBody, readVersionField, UUID } from '../http.mts';
import type { Violation } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { ACCOUNTING_SCENARIO_IDS } from '../scenarios.mts';
import type { FakeMappingSet, RunState } from '../state.mts';
import { accountName, chartOf, glAccountIdForCode } from './gl-accounts.mts';

/**
 * Account mapping sets (`AccountMappingSetController`, completion contract section 9). Offset pages;
 * a bad `page` or `size` is `422 accounting.history_page_invalid`, not the usual 400.
 *
 * Not modelled: the check of each account mapping against the approved posting rules at submit and
 * approve (`mapping_set_shape_conflict`, `functional_currency_unavailable`), rate limits, a lost
 * concurrent write (`mapping_set_stale` comes only from a `row_version`).
 *
 * Seed (per run, on first use): 12 sets, ids `mappingSetSeedId(1)` to `(12)`, in code order below.
 */

interface RoleRule {
  classes: readonly string[];
  control: boolean;
  designation?: string;
  alsoDesignated?: string;
}

const rule = (classes: string, control = false): RoleRule => ({
  classes: classes.split(' '),
  control,
});

/** `AccountRole`, in declaration order, with `AccountMappingPolicy`'s classes and control flag. */
const ROLES: Readonly<Record<string, RoleRule>> = {
  CASH: rule('ASSET'),
  SETTLEMENT: rule('ASSET LIABILITY'),
  PRINCIPAL: rule('ASSET', true),
  INTEREST_RECEIVABLE: rule('ASSET', true),
  INTEREST_INCOME: rule('INCOME'),
  INTEREST_IN_SUSPENSE: rule('ASSET LIABILITY'),
  FEES: rule('INCOME'),
  FEES_RECEIVABLE: rule('ASSET', true),
  PENALTY_INCOME: rule('INCOME'),
  MEMBER_DEPOSITS: rule('LIABILITY', true),
  SAVINGS_DEPOSITS: rule('LIABILITY', true),
  SHARE_CAPITAL: rule('EQUITY LIABILITY', true),
  INTEREST_EXPENSE: rule('EXPENSE'),
  INTEREST_PAYABLE: rule('LIABILITY', true),
  TAX_PAYABLE: rule('LIABILITY'),
  LOSS_ALLOWANCE: rule('ASSET LIABILITY'),
  IMPAIRMENT_EXPENSE: rule('EXPENSE'),
  RECOVERY_INCOME: rule('INCOME'),
  CLEARING: { ...rule('ASSET LIABILITY'), alsoDesignated: 'RECEIPTS_CLEARING' },
  DIVIDEND_RESERVE: rule('EQUITY'),
  DEPOSIT_INTEREST_RESERVE: rule('EQUITY'),
  UNCLAIMED_RESERVE: rule('EQUITY'),
  MEMBER_PAYABLE: rule('LIABILITY', true),
  PAYOUTS_CLEARING: { ...rule('ASSET LIABILITY'), designation: 'PAYOUTS_CLEARING' },
  CASH_OVER_SHORT: { ...rule('INCOME EXPENSE'), designation: 'CASH_OVER_SHORT' },
  TRANSIT: rule('ASSET'),
  SUSPENSE: rule('LIABILITY', true),
  INSURANCE_PAYABLE: rule('LIABILITY'),
};
export const ACCOUNT_ROLE_NAMES: readonly string[] = Object.keys(ROLES);

const STATUSES: readonly string[] = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'RETIRED',
  'CANCELLED',
];
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_.-]{0,63}$/;
const NAME_MAX = 200;
const DESCRIPTION_MAX = 1000;
const REASON_MAX = 500;

const VIEW = 'account_mapping.view';
const PROPOSE = 'account_mapping.propose';
const APPROVE = 'account_mapping.approve';

export const mappingSetSeedId = (position: number): string =>
  `e8000000-0000-4000-8000-${String(position).padStart(12, '0')}`;

const LOANS: Readonly<Record<string, string>> = {
  CASH: '1000-2.2',
  PRINCIPAL: '1000-1.1',
  INTEREST_RECEIVABLE: '1000-3.1',
  INTEREST_INCOME: '4000-1.2',
  FEES: '4000-2.2',
};
const SAVINGS: Readonly<Record<string, string>> = {
  CASH: '1000-2.2',
  MEMBER_DEPOSITS: '2000-1.1',
  INTEREST_PAYABLE: '2000-2.1',
  INTEREST_EXPENSE: '5000-1.1',
};

type Member = 'accountant' | 'approver' | 'controller' | 'allRoles';
type Seed = readonly [
  code: string,
  name: string,
  status: string,
  author: Member,
  accounts: Readonly<Record<string, string>>,
  statusReason?: string,
];

/** The approver approved every approved and retired set; the all-roles member retired the latter. */
const SEEDS: readonly Seed[] = [
  ['KE-LOANS-1', 'Kenya loans', 'APPROVED', 'accountant', LOANS],
  ['KE-LOANS-2', 'Kenya loans with penalties', 'PENDING_APPROVAL', 'accountant', LOANS],
  ['KE-LOANS-3', 'Loans, cancelled draft', 'CANCELLED', 'accountant', LOANS, 'Entered twice'],
  [
    'KE-SAVINGS-1',
    'Kenya savings',
    'DRAFT',
    'accountant',
    SAVINGS,
    'Add the clearing account before you submit this again',
  ],
  ['KE-SAVINGS-2', 'Kenya savings, second draft', 'DRAFT', 'allRoles', SAVINGS],
  ['KE-SHARES-1', 'Kenya share accounts', 'PENDING_APPROVAL', 'allRoles', { CASH: '1000-2.2' }],
  ...[2021, 2022, 2023, 2024, 2025, 2026].map((year): Seed => [
    `OLD-${String(year)}`,
    `Accounts for ${String(year)}`,
    'RETIRED',
    'accountant',
    LOANS,
    'Replaced by a newer set',
  ]),
];

function seedSets(): FakeMappingSet[] {
  const member = (key: Member) => ACCOUNTING_SCENARIO_IDS.members[key].user;
  return SEEDS.map(([code, name, status, author, accounts, statusReason], index) => {
    const submitted = ['PENDING_APPROVAL', 'APPROVED', 'RETIRED'].includes(status);
    const decided = ['APPROVED', 'RETIRED'].includes(status);
    const retired = status === 'RETIRED';
    return {
      id: mappingSetSeedId(index + 1),
      code,
      name,
      description: code === 'KE-LOANS-1' ? 'Individual and group loans in Kenya shillings' : null,
      status,
      statusReason: statusReason ?? null,
      createdBy: member(author),
      submittedBy: submitted ? member(author) : null,
      submittedAt: submitted ? '2026-12-01T08:00:00Z' : null,
      decidedBy: decided ? member('approver') : null,
      decidedAt: decided ? '2026-12-02T09:30:00Z' : null,
      retiredBy: retired ? member('allRoles') : null,
      retiredAt: retired ? '2026-12-03T10:00:00Z' : null,
      rowVersion: retired ? 3 : decided ? 2 : submitted ? 1 : 0,
      mappings: Object.fromEntries(
        Object.entries(accounts).map(([role, account]) => [role, glAccountIdForCode(account)]),
      ),
    };
  });
}

/** The run's mapping sets, seeded on first use. */
export function mappingSetsOf(state: RunState): FakeMappingSet[] {
  state.mappingSets ??= seedSets();
  return state.mappingSets;
}

const setWire = (set: FakeMappingSet) => ({
  id: set.id,
  code: set.code,
  name: set.name,
  description: set.description,
  status: set.status,
  status_reason: set.statusReason,
  created_by: set.createdBy,
  submitted_by: set.submittedBy,
  submitted_at: set.submittedAt,
  decided_by: set.decidedBy,
  decided_at: set.decidedAt,
  retired_by: set.retiredBy,
  retired_at: set.retiredAt,
  row_version: set.rowVersion,
});

const invalidJson = () => problem(400, 'invalid_json', 'Malformed request body.');
const validationFailed = (violations: Violation[]) =>
  problem(400, 'validation_failed', 'Validation failed.', violations);
const invalid = (detail: string) => problem(422, 'accounting.mapping_set_invalid', detail);

/** An offset page whose bad `page` or `size` is this route's own 422. */
function historyPage<T>(items: readonly T[], query: URLSearchParams) {
  const bounds = [
    ['page', 0, Number.MAX_SAFE_INTEGER],
    ['size', 1, 100],
  ] as const;
  for (const [name, min, max] of bounds) {
    const raw = query.get(name);
    if (raw === null) continue;
    if (!/^-?\d+$/.test(raw)) throw problem(400, 'invalid_parameter', `Invalid ${name}.`);
    if (Number(raw) < min || Number(raw) > max) {
      throw problem(422, 'accounting.history_page_invalid', `The ${name} is out of range.`);
    }
  }
  return pageOf(items, query);
}

function mappingAccess(context: RouteContext, codes: readonly string[]): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  requireAuthority(access, codes);
  return access;
}

function idParam(context: RouteContext): string {
  const id = context.params.set_id ?? '';
  if (!UUID.test(id)) throw problem(400, 'invalid_parameter', 'The mapping set id is not valid.');
  return id.toLowerCase();
}

function setOr404(state: RunState, id: string): FakeMappingSet {
  const set = mappingSetsOf(state).find((candidate) => candidate.id === id);
  if (!set) throw problem(404, 'accounting.mapping_set_not_found', 'Mapping set not found.');
  return set;
}

/** The body's `mappings`: 1 to 24 `{account_role, account_id}` items (the bean's checks). */
function mappingsOf(value: unknown): [role: string, accountId: string][] {
  if (!Array.isArray(value)) throw invalidJson();
  if (value.length < 1 || value.length > ACCOUNT_ROLE_NAMES.length) {
    throw validationFailed([
      { field: 'mappings', code: 'Size', message: 'size must be between 1 and 18' },
    ]);
  }
  return value.map((item: unknown) => {
    const mapping = objectBody(item, ['account_role', 'account_id']);
    const { account_role: role, account_id: accountId } = mapping;
    if (typeof role !== 'string' || !Object.hasOwn(ROLES, role)) throw invalidJson();
    if (typeof accountId !== 'string' || !UUID.test(accountId)) throw invalidJson();
    return [role, accountId.toLowerCase()];
  });
}

/** `AccountMappingCompatibility`: each account exists, is active and postable, holds the
 * designation its role asks for (none for most) and fits its role. The refusal names the role, never the account. */
function requireMappable(state: RunState, mappings: Readonly<Record<string, string>>): void {
  for (const role of ACCOUNT_ROLE_NAMES) {
    const accountId = mappings[role];
    if (accountId === undefined) continue;
    const account = chartOf(state).find((candidate) => candidate.id === accountId);
    const allowed = ROLES[role];
    const fits =
      account !== undefined &&
      allowed !== undefined &&
      account.status === 'ACTIVE' &&
      account.usage === 'POSTABLE' &&
      (account.designation === (allowed.designation ?? null) ||
        (account.designation !== null && account.designation === allowed.alsoDesignated)) &&
      allowed.classes.includes(account.accountClass) &&
      (allowed.control || !account.isControlAccount);
    if (!fits) {
      throw problem(
        422,
        'accounting.mapping_account_invalid',
        `The account mapped to ${role} must be an active, postable account of a class that role admits, and not a designated one.`,
      );
    }
  }
}

function uniqueMappings(pairs: readonly [string, string][]): Record<string, string> {
  if (new Set(pairs.map(([role]) => role)).size !== pairs.length) {
    throw invalid('A role is mapped more than once.');
  }
  return Object.fromEntries(pairs);
}

function textField(body: Record<string, unknown>, key: string, max: number): string | null {
  const value = body[key];
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw invalidJson();
  if (value.length > max) {
    throw validationFailed([
      { field: key, code: 'Size', message: `size must be at most ${String(max)}` },
    ]);
  }
  return value;
}

const blankAsNull = (value: string | null) =>
  value === null || value.trim() === '' ? null : value.trim();

function requireStatus(set: FakeMappingSet, status: string): void {
  if (set.status !== status) {
    throw problem(
      409,
      'accounting.mapping_set_transition_not_allowed',
      'The mapping set does not allow this in its current status.',
    );
  }
}

const notTheMaker = () =>
  problem(403, 'accounting.mapping_set_not_the_maker', 'Only the author can do this.');

function move(set: FakeMappingSet, status: string, reason: string | null): void {
  set.status = status;
  set.statusReason = reason;
  set.rowVersion += 1;
}

const now = () => new Date().toISOString();

const stale = () => problem(409, 'accounting.mapping_set_stale', 'The mapping set has changed.');

/** The status each move starts from: any other is refused as that, before the version is compared. */
const MOVES_FROM: Partial<Record<string, string>> = {
  submit: 'DRAFT',
  approve: 'PENDING_APPROVAL',
  return: 'PENDING_APPROVAL',
  cancel: 'DRAFT',
  retire: 'APPROVED',
};

/** A route that moves a set. `reasoned` ones refuse a missing reason before the lookup (§8). */
function transition(
  verb: string,
  codes: readonly string[],
  reasoned: boolean,
  act: (access: AccessContext, set: FakeMappingSet, reason: string | null) => void,
): Route {
  return route(
    'POST',
    `/api/v1/accounting/account-mapping-sets/:set_id/${verb}`,
    async (context) => {
      const access = mappingAccess(context, codes);
      const id = idParam(context);
      const raw = await readBody(context.req);
      const body =
        raw === undefined ? {} : objectBody(raw, ['row_version', ...(reasoned ? ['reason'] : [])]);
      const read = readVersionField(body);
      const [only] = codes;
      if (codes.length === 1 && only !== undefined) requirePermission(access, only);
      else if (!codes.some((code) => access.tenantPermissions.has(code))) {
        requirePermission(access, PROPOSE);
      }
      let reason: string | null = null;
      if (reasoned) {
        reason = blankAsNull(textField(body, 'reason', Number.MAX_SAFE_INTEGER));
        if (reason === null) {
          throw problem(422, 'accounting.mapping_set_reason_required', 'A reason is required.');
        }
        if (Array.from(reason).length > REASON_MAX) {
          throw problem(422, 'accounting.reason_too_long', 'The reason is too long.');
        }
      }
      sendIdempotent(context, body, () => {
        const set = setOr404(context.state, id);
        if (read !== null && set.status === MOVES_FROM[verb] && set.rowVersion !== read) {
          throw stale();
        }
        act(access, set, reason);
        recordAuditEvent(context.state, access, {
          entityType: 'ACCOUNT_MAPPING_SET',
          entityId: set.id,
          action: `account_mapping.${verb}`,
          reason: null,
        });
        return setWire(set);
      });
    },
  );
}

const BASE = '/api/v1/accounting/account-mapping-sets';

export const accountMappingRoutes: readonly Route[] = [
  route('GET', BASE, (context) => {
    const access = mappingAccess(context, [VIEW]);
    const status = context.query.get('status');
    if (status !== null && !STATUSES.includes(status)) {
      throw problem(400, 'invalid_parameter', 'Invalid status.');
    }
    requirePermission(access, VIEW);
    const sets = mappingSetsOf(context.state)
      .filter((set) => status === null || set.status === status)
      .sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : a.id < b.id ? -1 : 1));
    const page = historyPage(sets, context.query);
    sendNamed(context, { ...page, items: page.items.map(setWire) });
  }),

  route('GET', `${BASE}/:set_id`, (context) => {
    const access = mappingAccess(context, [VIEW]);
    const id = idParam(context);
    requirePermission(access, VIEW);
    sendNamed(context, setWire(setOr404(context.state, id)));
  }),

  route('GET', `${BASE}/:set_id/mappings`, (context) => {
    const access = mappingAccess(context, [VIEW]);
    const id = idParam(context);
    requirePermission(access, VIEW);
    historyPage([], context.query);
    const { mappings } = setOr404(context.state, id);
    const items = ACCOUNT_ROLE_NAMES.flatMap((role) =>
      mappings[role] === undefined
        ? []
        : [
            {
              account_role: role,
              account_id: mappings[role],
              ...accountName(context.state, mappings[role]),
            },
          ],
    );
    sendNamed(context, historyPage(items, context.query));
  }),

  route('POST', BASE, async (context) => {
    const access = mappingAccess(context, [PROPOSE]);
    const body = objectBody(await readBody(context.req), [
      'code',
      'name',
      'description',
      'mappings',
    ]);
    if (typeof body.code !== 'string' || typeof body.name !== 'string') throw invalidJson();
    const code = body.code;
    if (!CODE_PATTERN.test(code)) {
      throw validationFailed([{ field: 'code', code: 'Pattern', message: 'is not valid' }]);
    }
    const name = blankAsNull(textField(body, 'name', NAME_MAX));
    if (name === null) {
      throw validationFailed([{ field: 'name', code: 'NotBlank', message: 'must not be blank' }]);
    }
    const description = blankAsNull(textField(body, 'description', DESCRIPTION_MAX));
    const pairs = mappingsOf(body.mappings);
    requirePermission(access, PROPOSE);
    sendIdempotent(
      context,
      body,
      () => {
        const mappings = uniqueMappings(pairs);
        requireMappable(context.state, mappings);
        const sets = mappingSetsOf(context.state);
        if (sets.some((set) => set.code === code && set.status !== 'CANCELLED')) {
          throw problem(409, 'accounting.mapping_set_duplicate', 'The code is already in use.');
        }
        const created: FakeMappingSet = {
          id: randomUUID(),
          code,
          name,
          description,
          status: 'DRAFT',
          statusReason: null,
          createdBy: access.claims.userId,
          submittedBy: null,
          submittedAt: null,
          decidedBy: null,
          decidedAt: null,
          retiredBy: null,
          retiredAt: null,
          rowVersion: 0,
          mappings,
        };
        sets.push(created);
        context.res.setHeader('Location', `${BASE}/${created.id}`);
        return setWire(created);
      },
      201,
    );
  }),

  route('PATCH', `${BASE}/:set_id`, async (context) => {
    const access = mappingAccess(context, [PROPOSE]);
    const id = idParam(context);
    const body = objectBody(await readBody(context.req), [
      'row_version',
      'name',
      'description',
      'mappings',
    ]);
    const version = body.row_version;
    if (typeof version !== 'number' || !Number.isInteger(version) || version < 0) {
      throw validationFailed([{ field: 'row_version', code: 'NotNull', message: 'is required' }]);
    }
    if (Object.keys(body).length === 1) {
      throw problem(400, 'validation_failed', 'At least one field is required.');
    }
    if (body.name === null || body.mappings === null) {
      throw validationFailed([{ field: 'name', code: 'NotNull', message: 'cannot be cleared' }]);
    }
    const name = textField(body, 'name', NAME_MAX);
    const description = textField(body, 'description', DESCRIPTION_MAX);
    const pairs = body.mappings === undefined ? null : mappingsOf(body.mappings);
    requirePermission(access, PROPOSE);
    sendIdempotent(context, body, () => {
      if (name?.trim() === '') throw invalid('The name must not be blank.');
      const mappings = pairs === null ? null : uniqueMappings(pairs);
      if (mappings !== null) requireMappable(context.state, mappings);
      const set = setOr404(context.state, id);
      requireStatus(set, 'DRAFT');
      if (set.createdBy !== access.claims.userId) throw notTheMaker();
      if (set.rowVersion !== version) {
        throw stale();
      }
      if (name !== null) set.name = name.trim();
      if ('description' in body) set.description = blankAsNull(description);
      if (mappings !== null) set.mappings = mappings;
      set.rowVersion += 1;
      return setWire(set);
    });
  }),

  transition('submit', [PROPOSE], false, (access, set) => {
    requireStatus(set, 'DRAFT');
    if (set.createdBy !== access.claims.userId) throw notTheMaker();
    requireMappable(access.state, set.mappings);
    move(set, 'PENDING_APPROVAL', null);
    set.submittedBy = access.claims.userId;
    set.submittedAt = now();
  }),

  transition('approve', [APPROVE], false, (access, set) => {
    requireStatus(set, 'PENDING_APPROVAL');
    const actor = access.claims.userId;
    if (set.createdBy === actor || set.submittedBy === actor) {
      throw problem(
        403,
        'accounting.mapping_set_self_approval',
        'The author or submitter cannot approve this mapping set.',
      );
    }
    requireMappable(access.state, set.mappings);
    move(set, 'APPROVED', null);
    set.decidedBy = actor;
    set.decidedAt = now();
  }),

  // No second-person check here: a creator who may approve can return their own set (contract §7).
  transition('return', [APPROVE], true, (_access, set, reason) => {
    requireStatus(set, 'PENDING_APPROVAL');
    move(set, 'DRAFT', reason);
    set.submittedBy = null;
    set.submittedAt = null;
  }),

  transition('cancel', [PROPOSE, APPROVE], true, (access, set, reason) => {
    if (set.createdBy !== access.claims.userId) requirePermission(access, APPROVE);
    requireStatus(set, 'DRAFT');
    move(set, 'CANCELLED', reason);
  }),

  transition('retire', [APPROVE], true, (access, set, reason) => {
    requireStatus(set, 'APPROVED');
    if (set.decidedBy === access.claims.userId) {
      throw problem(
        403,
        'accounting.mapping_set_retirer_is_approver',
        'The approver cannot retire this mapping set.',
      );
    }
    move(set, 'RETIRED', reason);
    set.retiredBy = access.claims.userId;
    set.retiredAt = now();
  }),
];
