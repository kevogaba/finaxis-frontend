import { randomUUID } from 'node:crypto';
import {
  actorRef,
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import { objectBody, problem, readBody, sendJson, stringField, UUID } from '../http.mts';
import type { Violation } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import { ACCOUNTING_SCENARIO_IDS } from '../scenarios.mts';
import type { FakeGlAccount, RunState } from '../state.mts';
import { mappingSetsOf } from './account-mappings.mts';

/**
 * The chart of accounts (`GlAccountController`, contract §B). The list is keyset by account code:
 * `cursor` is the last code of the previous page, and a full page always returns one, so the page
 * after a full last page is empty with a null cursor (§A.2). Cancelled accounts are not listed.
 *
 * Seed (per run, on the first call): 60 accounts in a three-level chart, 59 of them listed. Codes:
 * six roots `1000`…`6000`, each with three groups `<root>-1`…`<root>-3`, each with two postable
 * accounts `<group>.1` and `<group>.2`. Ids are `e4000000-0000-4000-8000-<12-digit position>`,
 * where position is the account's place in code order (1 to 60). Five control accounts sit at
 * `1000-1.1`, `1000-2.1`, `1000-3.1`, `2000-1.1` and `2000-2.1`. `4000-1.1` is `PENDING_APPROVAL`,
 * `5000-2.2` is a `DRAFT`, `3000-2.1` and `6000-3.2` are `INACTIVE`, and `6000-1.2` is `CANCELLED`
 * (hidden from the list). The accountant authored every seeded account and submitted each one
 * past draft; the approver approved the `ACTIVE` and `INACTIVE` ones.
 */

const CODE_PATTERN = /^[A-Za-z0-9._-]{1,32}$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const CLASSES: readonly string[] = ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'];
const USAGES: readonly string[] = ['HEADER', 'POSTABLE'];
const WATCH_KINDS: readonly string[] = ['SUSPENSE', 'CLEARING'];
const DESIGNATIONS: readonly string[] = [
  'FX_ROUNDING',
  'FX_REVALUATION',
  'FX_REALISED',
  'RETAINED_EARNINGS',
  'STATUTORY_RESERVE',
  'INTER_BRANCH',
  'RECEIPTS_CLEARING',
  'PAYOUTS_CLEARING',
  'CASH_OVER_SHORT',
];
const SUBLEDGER_KINDS: readonly string[] = [
  'SAVINGS_DEPOSITS',
  'MEMBER_DEPOSITS',
  'SHARE_CAPITAL',
  'LOAN_PRINCIPAL',
  'ACCRUED_INTEREST_RECEIVABLE',
  'ACCRUED_INTEREST_PAYABLE',
  'TELLER_CASH',
  'SUSPENSE',
];
/** The currencies this fake knows, each with a minor unit (ponytail: a short list, not the JDK's). */
const KNOWN_CURRENCIES: readonly string[] = ['KES', 'UGX', 'TZS', 'USD', 'EUR', 'GBP'];
const NAME_MAX = 200;
const DESCRIPTION_MAX = 1000;
const REASON_MAX = 500;
const MAX_DEPTH = 6;
const DEFAULT_PAGE_SIZE = 25;
const FUNCTIONAL_UNAVAILABLE = 'XXX';

const CREATE_KEYS = [
  'code',
  'name',
  'account_class',
  'usage',
  'parent_account_id',
  'description',
  'is_contra_account',
  'manual_posting_allowed',
  'is_control_account',
  'control_subledger_kind',
  'currency_code',
  'designation',
  'balance_watch',
  'is_monetary',
];
const UPDATE_KEYS = [
  'code',
  'name',
  'usage',
  'description',
  'parent_account_id',
  'manual_posting_allowed',
  'is_control_account',
  'control_subledger_kind',
  'currency_code',
  'designation',
  'balance_watch',
  'is_monetary',
];

const SEED_TIME = '2026-12-01T08:00:00Z';
const SEED_MAKER = ACCOUNTING_SCENARIO_IDS.members.accountant.user;
const SEED_APPROVER = ACCOUNTING_SCENARIO_IDS.members.approver.user;

/** The id of the seeded account at `position` (1 to 60, in code order). */
export const glAccountSeedId = (position: number): string =>
  `e4000000-0000-4000-8000-${String(position).padStart(12, '0')}`;

const SEED_ROOTS: readonly (readonly [code: string, name: string, accountClass: string])[] = [
  ['1000', 'Assets', 'ASSET'],
  ['2000', 'Liabilities', 'LIABILITY'],
  ['3000', 'Equity', 'EQUITY'],
  ['4000', 'Income', 'INCOME'],
  ['5000', 'Expenses', 'EXPENSE'],
  ['6000', 'Other assets', 'ASSET'],
];
const SEED_CONTROLS: Readonly<Record<string, string>> = {
  '1000-1.1': 'LOAN_PRINCIPAL',
  '1000-2.1': 'TELLER_CASH',
  '1000-3.1': 'ACCRUED_INTEREST_RECEIVABLE',
  '2000-1.1': 'SAVINGS_DEPOSITS',
  '2000-2.1': 'ACCRUED_INTEREST_PAYABLE',
};
/** Holds realised FX, so a manual journal can settle a line at its carrying value. */
const SEED_FX_REALISED = '4000-2.1';
/** Holds retained earnings in the year-end and surplus-appropriation scenarios only. */
export const YEAR_END_RETAINED = '3000-1.1';
/** Holds the revaluation gain or loss in the FX revaluation scenarios only. */
const REVALUATION_GAIN_LOSS = '4000-2.2';
const SEED_STATUSES: Readonly<Record<string, string>> = {
  '4000-1.1': 'PENDING_APPROVAL',
  '5000-2.2': 'DRAFT',
  '3000-2.1': 'INACTIVE',
  '6000-3.2': 'INACTIVE',
  '6000-1.2': 'CANCELLED',
};

const byCode = (a: { code: string }, b: { code: string }): number =>
  a.code < b.code ? -1 : a.code > b.code ? 1 : 0;

const monetaryByDefault = (accountClass: string): boolean =>
  accountClass === 'ASSET' || accountClass === 'LIABILITY';

/** `GlAccountCurrencyPolicy.monetaryDefault`: an inter-branch account is never monetary. */
const monetaryDefault = (accountClass: string, designation: string | null): boolean =>
  designation !== 'INTER_BRANCH' && monetaryByDefault(accountClass);

/** Contract §B.3: a debit-normal class (asset, expense) flipped by a contra account. */
const normalBalance = (account: FakeGlAccount): 'DEBIT' | 'CREDIT' =>
  (account.accountClass === 'ASSET' || account.accountClass === 'EXPENSE') !==
  account.isContraAccount
    ? 'DEBIT'
    : 'CREDIT';

const isLive = (account: FakeGlAccount): boolean => account.status !== 'CANCELLED';

function seedChart(): FakeGlAccount[] {
  const rows: {
    code: string;
    name: string;
    accountClass: string;
    usage: string;
    parent: string | null;
  }[] = [];
  for (const [rootCode, rootName, accountClass] of SEED_ROOTS) {
    rows.push({ code: rootCode, name: rootName, accountClass, usage: 'HEADER', parent: null });
    for (let group = 1; group <= 3; group += 1) {
      const groupCode = `${rootCode}-${String(group)}`;
      rows.push({
        code: groupCode,
        name: `${rootName}, group ${String(group)}`,
        accountClass,
        usage: 'HEADER',
        parent: rootCode,
      });
      for (let leaf = 1; leaf <= 2; leaf += 1) {
        rows.push({
          code: `${groupCode}.${String(leaf)}`,
          name: `${rootName} account ${String(group)}.${String(leaf)}`,
          accountClass,
          usage: 'POSTABLE',
          parent: groupCode,
        });
      }
    }
  }
  rows.sort(byCode);
  const idOf = new Map(rows.map((row, index) => [row.code, glAccountSeedId(index + 1)]));
  return rows.map((row) => {
    const status = SEED_STATUSES[row.code] ?? 'ACTIVE';
    const kind = SEED_CONTROLS[row.code] ?? null;
    const approved = status === 'ACTIVE' || status === 'INACTIVE';
    const submitted = approved || status === 'PENDING_APPROVAL';
    return {
      id: idOf.get(row.code) ?? glAccountSeedId(0),
      code: row.code,
      name: row.name,
      accountClass: row.accountClass,
      usage: row.usage,
      status,
      parentAccountId: row.parent === null ? null : (idOf.get(row.parent) ?? null),
      description: null,
      isContraAccount: false,
      manualPostingAllowed: row.usage === 'POSTABLE' && row.code !== SEED_FX_REALISED,
      isControlAccount: kind !== null,
      controlSubledgerKind: kind,
      // `1000-3.2` is a USD asset (manual journals, slice 4); every other seeded account is KES.
      currencyCode: row.code === '1000-3.2' ? 'USD' : 'KES',
      designation: row.code === SEED_FX_REALISED ? 'FX_REALISED' : null,
      balanceWatch: null,
      isMonetary: monetaryByDefault(row.accountClass),
      statusReason: status === 'INACTIVE' ? 'Dormant since the 2025 review' : null,
      rowVersion: approved ? 2 : 1,
      createdBy: SEED_MAKER,
      submittedBy: submitted ? SEED_MAKER : undefined,
      approvedBy: approved ? SEED_APPROVER : undefined,
      createdAt: SEED_TIME,
      updatedAt: SEED_TIME,
    };
  });
}

/** How many plain accounts an opening-balance run adds, so that its draft spans several pages. */
export const OPENING_EXTRA_ACCOUNTS = 130;
export const OPENING_INTER_BRANCH_ID = 'e4000000-0000-4000-8000-000000000999';
/** The share capital control account, which only an opening-balance run has. */
export const OPENING_SHARE_CAPITAL_ID = 'e4000000-0000-4000-8000-000000000998';
/** The control accounts of members' deposits, savings and the interest owed on them; likewise. */
export const OPENING_DEPOSIT_CONTROLS = {
  MEMBER_DEPOSITS: 'e4000000-0000-4000-8000-000000000997',
  SAVINGS_DEPOSITS: 'e4000000-0000-4000-8000-000000000996',
  ACCRUED_INTEREST_PAYABLE: 'e4000000-0000-4000-8000-000000000995',
} as const;
/** What members owe on their loans, and the interest on them; likewise. */
export const OPENING_LOAN_CONTROLS = {
  LOAN_PRINCIPAL: 'e4000000-0000-4000-8000-000000000994',
  ACCRUED_INTEREST_RECEIVABLE: 'e4000000-0000-4000-8000-000000000993',
} as const;
export const openingExtraAccountId = (n: number): string => glAccountSeedId(1000 + n);

/** The reserve accounts only a surplus-appropriation run has. */
export const APPROPRIATION_ACCOUNTS = {
  statutory: 'e4000000-0000-4000-8000-000000000901',
  welfare: 'e4000000-0000-4000-8000-000000000902',
  dividend: 'e4000000-0000-4000-8000-000000000903',
};

const appropriationChartAccounts = (): FakeGlAccount[] => [
  specialAccount({
    id: APPROPRIATION_ACCOUNTS.statutory,
    code: '3000-8.1',
    name: 'Statutory reserve',
    accountClass: 'EQUITY',
    designation: 'STATUTORY_RESERVE',
  }),
  specialAccount({
    id: APPROPRIATION_ACCOUNTS.welfare,
    code: '3000-8.2',
    name: 'Member welfare reserve',
    accountClass: 'EQUITY',
    designation: null,
  }),
  specialAccount({
    id: APPROPRIATION_ACCOUNTS.dividend,
    code: '3000-8.3',
    name: 'Dividend reserve',
    accountClass: 'EQUITY',
    designation: null,
  }),
];

/** An active, postable account that only some runs have. */
function specialAccount(
  values: Pick<FakeGlAccount, 'id' | 'code' | 'name' | 'accountClass' | 'designation'>,
): FakeGlAccount {
  return {
    ...values,
    usage: 'POSTABLE',
    status: 'ACTIVE',
    parentAccountId: null,
    description: null,
    isContraAccount: false,
    manualPostingAllowed: values.designation === null,
    isControlAccount: false,
    controlSubledgerKind: null,
    currencyCode: 'KES',
    isMonetary: monetaryDefault(values.accountClass, values.designation),
    balanceWatch: null,
    statusReason: null,
    rowVersion: 2,
    createdBy: SEED_MAKER,
    submittedBy: SEED_MAKER,
    approvedBy: SEED_APPROVER,
    createdAt: SEED_TIME,
    updatedAt: SEED_TIME,
  };
}

/** The accounts only an opening-balance run has: the inter-branch account and many plain ones. */
function openingChartAccounts(): FakeGlAccount[] {
  return [
    specialAccount({
      id: OPENING_INTER_BRANCH_ID,
      code: '2000-9.9',
      name: 'Inter-branch settlement',
      accountClass: 'LIABILITY',
      designation: 'INTER_BRANCH',
    }),
    {
      ...specialAccount({
        id: OPENING_SHARE_CAPITAL_ID,
        code: '3000-9.1',
        name: "Members' share capital",
        accountClass: 'EQUITY',
        designation: null,
      }),
      manualPostingAllowed: false,
      isControlAccount: true,
      controlSubledgerKind: 'SHARE_CAPITAL',
    },
    ...(
      [
        ['MEMBER_DEPOSITS', '2000-9.1', "Members' deposits", 'LIABILITY'],
        ['SAVINGS_DEPOSITS', '2000-9.2', "Members' savings", 'LIABILITY'],
        ['ACCRUED_INTEREST_PAYABLE', '2000-9.3', 'Interest owed on savings', 'LIABILITY'],
        ['LOAN_PRINCIPAL', '1000-9.1', 'Loans to members', 'ASSET'],
        ['ACCRUED_INTEREST_RECEIVABLE', '1000-9.2', 'Interest owed on loans', 'ASSET'],
      ] as const
    ).map(([kind, code, name, accountClass]) => ({
      ...specialAccount({
        id: { ...OPENING_DEPOSIT_CONTROLS, ...OPENING_LOAN_CONTROLS }[kind],
        code,
        name,
        accountClass,
        designation: null,
      }),
      manualPostingAllowed: false,
      isControlAccount: true,
      controlSubledgerKind: kind,
    })),
    ...Array.from({ length: OPENING_EXTRA_ACCOUNTS }, (_, index) => {
      const n = String(index + 1).padStart(3, '0');
      return specialAccount({
        id: openingExtraAccountId(index + 1),
        code: `1900-${n}`,
        name: `Branch equipment ${n}`,
        accountClass: 'ASSET',
        designation: null,
      });
    }),
  ];
}

/** The run's chart, seeded on first use (`RunState.glAccounts` is absent until then). */
export function chartOf(state: RunState): FakeGlAccount[] {
  if (state.glAccounts === undefined) {
    state.glAccounts = [
      ...seedChart(),
      ...(state.openingSeed === undefined ? [] : openingChartAccounts()),
      ...(state.appropriationSeed === undefined ? [] : appropriationChartAccounts()),
    ].sort(byCode);
    const retained = state.glAccounts.find((account) => account.code === YEAR_END_RETAINED);
    const holdsRetained = state.atYearEnd === true || state.appropriationSeed !== undefined;
    if (holdsRetained && retained) retained.designation = 'RETAINED_EARNINGS';
    const watched = state.glAccounts.find((account) => account.code === state.watchedAccountCode);
    if (watched) watched.balanceWatch = 'SUSPENSE';
    const gainLoss = state.glAccounts.find((account) => account.code === REVALUATION_GAIN_LOSS);
    if (state.revaluesFx && gainLoss) {
      gainLoss.designation = 'FX_REVALUATION';
      gainLoss.manualPostingAllowed = false;
    }
  }
  return state.glAccounts;
}

/** The code and present name a record gives beside an account's id. */
export function accountName(state: RunState, accountId: string) {
  const account = chartOf(state).find(({ id }) => id === accountId);
  return { account_code: account?.code ?? '', account_name: account?.name ?? '' };
}

/** The seeded id of the account with `code` (the seed's ids are fixed by code order, so this is the
 * same in every run). Throws for a code the seed does not hold: a fake-only helper for the specs. */
let seedIdsByCode: Map<string, string> | undefined;
export function glAccountIdForCode(code: string): string {
  seedIdsByCode ??= new Map(seedChart().map((account) => [account.code, account.id]));
  const id = seedIdsByCode.get(code);
  if (id === undefined) throw new Error(`no seeded GL account ${code}`);
  return id;
}

/** `GlAccountResponse` (contract §B.3). */
const accountWire = (access: AccessContext, account: FakeGlAccount) => ({
  id: account.id,
  code: account.code,
  name: account.name,
  account_class: account.accountClass,
  usage: account.usage,
  status: account.status,
  normal_balance: normalBalance(account),
  parent_account_id: account.parentAccountId,
  description: account.description,
  is_contra_account: account.isContraAccount,
  manual_posting_allowed: account.manualPostingAllowed,
  is_control_account: account.isControlAccount,
  control_subledger_kind: account.controlSubledgerKind,
  currency_code: account.currencyCode,
  designation: account.designation,
  balance_watch: account.balanceWatch,
  is_monetary: account.isMonetary,
  status_reason: account.statusReason,
  row_version: account.rowVersion,
  created_by: actorRef(access, access.organisation.id, account.createdBy),
  submitted_by: actorRef(access, access.organisation.id, account.submittedBy),
  approved_by: actorRef(access, access.organisation.id, account.approvedBy),
});

export function chartAccess(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  return access;
}

const invalidJson = () => problem(400, 'invalid_json', 'Malformed request body.');
const validationFailed = (violations: Violation[]) =>
  problem(400, 'validation_failed', 'Validation failed.', violations);
const invalidCode = () => problem(400, 'invalid_parameter', 'The account code is not valid.');
const reasonTooLong = (code: string) =>
  problem(422, code, 'The reason is longer than 500 characters.');

function enumOf(value: unknown, allowed: readonly string[]): string {
  if (typeof value !== 'string' || !allowed.includes(value)) throw invalidJson();
  return value;
}

function booleanOf(value: unknown): boolean {
  if (typeof value !== 'boolean') throw invalidJson();
  return value;
}

function uuidOf(value: unknown): string {
  if (typeof value !== 'string' || !UUID.test(value)) throw invalidJson();
  return value.toLowerCase();
}

function nameOf(value: unknown): string {
  if (typeof value !== 'string') throw invalidJson();
  if (value.trim() === '') {
    throw validationFailed([{ field: 'name', code: 'NotBlank', message: 'must not be blank' }]);
  }
  if (value.length > NAME_MAX) {
    throw validationFailed([
      { field: 'name', code: 'Size', message: `size must be between 1 and ${String(NAME_MAX)}` },
    ]);
  }
  return value;
}

/** A description: blank is stored as null; over 1000 characters is `validation_failed`. */
function descriptionOf(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw invalidJson();
  if (value.trim() === '') return null;
  if (value.length > DESCRIPTION_MAX) {
    throw validationFailed([
      {
        field: 'description',
        code: 'Size',
        message: `size must be at most ${String(DESCRIPTION_MAX)}`,
      },
    ]);
  }
  return value;
}

function currencyOf(value: unknown): string {
  if (typeof value !== 'string') throw invalidJson();
  if (!CURRENCY_PATTERN.test(value)) {
    throw validationFailed([
      { field: 'currency_code', code: 'Pattern', message: 'must match "^[A-Z]{3}$"' },
    ]);
  }
  return value;
}

/** The chart's problem codes that a sentence names (contract §B.4), each with its status. */
const notFound = () => problem(404, 'accounting.gl_account_not_found', 'GL account not found.');
export const notAmendable = () =>
  problem(
    409,
    'accounting.gl_account_not_amendable',
    'The account cannot be amended in its status.',
  );
const transitionNotAllowed = () =>
  problem(409, 'accounting.gl_account_transition_not_allowed', 'The transition is not allowed.');
export const notTheMaker = () =>
  problem(403, 'accounting.gl_account_not_the_maker', 'Only the author can change this account.');
const duplicateCode = () =>
  problem(409, 'accounting.gl_account_duplicate_code', 'An account with this code already exists.');
const designationTaken = () =>
  problem(409, 'accounting.gl_account_designation_taken', 'The designation is already held.');
const designationInvalid = () =>
  problem(
    422,
    'accounting.gl_account_designation_invalid',
    'The account cannot hold the designation.',
  );
const designatedInUse = (designation: string) =>
  problem(
    409,
    `accounting.${designation.toLowerCase()}_account_in_use`,
    'The account holds a designation and stays in the chart.',
  );
const controlDuplicate = () =>
  problem(
    409,
    'accounting.control_account_duplicate',
    'A control account already exists for this.',
  );
const controlInvalid = () =>
  problem(422, 'accounting.control_account_invalid', 'The control classification is not valid.');
const currencyInvalid = () =>
  problem(422, 'accounting.currency_invalid', 'The currency is not valid.');
const monetaryInvalid = () =>
  problem(
    422,
    'accounting.gl_account_monetary_class_invalid',
    'Only an asset or liability can be monetary.',
  );
const pnlCurrency = () =>
  problem(
    422,
    'accounting.profit_and_loss_account_currency_not_functional',
    'Income and expense accounts are held in the functional currency.',
  );
const hierarchyCycle = () =>
  problem(422, 'accounting.gl_account_hierarchy_cycle', 'The parent would create a cycle.');
const hierarchyTooDeep = () =>
  problem(422, 'accounting.gl_account_hierarchy_too_deep', 'The chart is nested too deep.');
const classMismatch = () =>
  problem(422, 'accounting.gl_account_class_mismatch', "A child's class must match its parent's.");
const parentNotActive = () =>
  problem(422, 'accounting.gl_account_parent_not_active', 'The parent account is not active.');
const invalidParent = () =>
  problem(404, 'accounting.gl_account_invalid_parent', 'Parent account not found.');

/** The account's ancestors, root first, excluding the account. */
function ancestorsOf(chart: readonly FakeGlAccount[], account: FakeGlAccount): FakeGlAccount[] {
  const chain: FakeGlAccount[] = [];
  const seen = new Set([account.id]);
  let parentId = account.parentAccountId;
  while (parentId !== null && !seen.has(parentId)) {
    const parent = chart.find((candidate) => candidate.id === parentId);
    if (!parent) break;
    seen.add(parent.id);
    chain.unshift(parent);
    parentId = parent.parentAccountId;
  }
  return chain;
}

const depthOf = (chart: readonly FakeGlAccount[], account: FakeGlAccount): number =>
  ancestorsOf(chart, account).length + 1;

/** The parent rules a child takes on create or a parent move (`ChartHierarchyPolicy`). */
function requireParent(
  chart: readonly FakeGlAccount[],
  account: FakeGlAccount | null,
  parentId: string,
  accountClass: string,
): FakeGlAccount {
  const parent = chart.find((candidate) => candidate.id === parentId);
  if (!parent) throw invalidParent();
  if (
    account !== null &&
    [parent, ...ancestorsOf(chart, parent)].some((a) => a.id === account.id)
  ) {
    throw hierarchyCycle();
  }
  if (parent.status !== 'ACTIVE') throw parentNotActive();
  if (parent.accountClass !== accountClass) throw classMismatch();
  if (depthOf(chart, parent) + 1 > MAX_DEPTH) throw hierarchyTooDeep();
  return parent;
}

/** A control account is flagged with its sub-ledger kind; one per kind and currency. */
function requireControl(
  chart: readonly FakeGlAccount[],
  self: FakeGlAccount | null,
  isControl: boolean,
  kind: string | null,
  currency: string,
): void {
  if (isControl !== (kind !== null)) throw controlInvalid();
  if (!isControl) return;
  const clash = chart.some(
    (candidate) =>
      isLive(candidate) &&
      candidate.id !== self?.id &&
      candidate.isControlAccount &&
      candidate.controlSubledgerKind === kind &&
      candidate.currencyCode === currency,
  );
  if (clash) throw controlDuplicate();
}

function requireDesignation(
  chart: readonly FakeGlAccount[],
  self: FakeGlAccount | null,
  designation: string | null,
): void {
  if (designation === null) return;
  if (chart.some((c) => isLive(c) && c.id !== self?.id && c.designation === designation)) {
    throw designationTaken();
  }
}

/** `GlAccountCurrencyPolicy.requireDesignationShape`, asked before the P&L currency rule. */
function requireDesignationShape(
  account: Pick<
    FakeGlAccount,
    | 'designation'
    | 'balanceWatch'
    | 'accountClass'
    | 'usage'
    | 'isControlAccount'
    | 'isContraAccount'
    | 'isMonetary'
    | 'manualPostingAllowed'
    | 'currencyCode'
  >,
  functional: string,
): void {
  if (account.designation === null) return;
  const pnl = account.accountClass === 'INCOME' || account.accountClass === 'EXPENSE';
  const clearing =
    account.balanceWatch === 'CLEARING' &&
    !account.isContraAccount &&
    !account.manualPostingAllowed;
  const shapes: Record<string, boolean> = {
    FX_ROUNDING: pnl && account.manualPostingAllowed,
    FX_REVALUATION: pnl && !account.manualPostingAllowed,
    FX_REALISED: pnl && !account.manualPostingAllowed,
    RETAINED_EARNINGS: account.accountClass === 'EQUITY' && !account.isContraAccount,
    STATUTORY_RESERVE:
      account.accountClass === 'EQUITY' &&
      !account.isContraAccount &&
      !account.manualPostingAllowed,
    INTER_BRANCH:
      monetaryByDefault(account.accountClass) &&
      !account.isContraAccount &&
      !account.manualPostingAllowed &&
      account.balanceWatch === null &&
      !account.isMonetary,
    RECEIPTS_CLEARING: clearing,
    PAYOUTS_CLEARING: clearing,
    CASH_OVER_SHORT: pnl && !account.isContraAccount && !account.manualPostingAllowed,
  };
  const fits =
    shapes[account.designation] === true &&
    account.usage === 'POSTABLE' &&
    !account.isControlAccount &&
    account.currencyCode === functional;
  if (!fits) throw designationInvalid();
}

/** `chk_gl_account_balance_watch_shape`: a postable, non-control asset or liability. */
function requireBalanceWatchShape(
  account: Pick<FakeGlAccount, 'balanceWatch' | 'accountClass' | 'usage' | 'isControlAccount'>,
): void {
  if (account.balanceWatch === null) return;
  if (
    !['ASSET', 'LIABILITY'].includes(account.accountClass) ||
    account.usage !== 'POSTABLE' ||
    account.isControlAccount
  ) {
    throw problem(
      422,
      'accounting.gl_account_balance_watch_invalid',
      'The account cannot be watched.',
    );
  }
}

/** A currency the chart can hold: a known code, and a P&L account only in the functional one. */
function requireCurrency(accountClass: string, currency: string, functional: string): void {
  if (!KNOWN_CURRENCIES.includes(currency)) throw currencyInvalid();
  if ((accountClass === 'INCOME' || accountClass === 'EXPENSE') && currency !== functional) {
    throw pnlCurrency();
  }
}

/** The create body's fields after its shape checks (`CreateGlAccountRequest`, §B.3). */
interface NewAccount {
  code: string;
  name: string;
  accountClass: string;
  usage: string;
  parentId: string | null;
  description: string | null;
  isContraAccount: boolean;
  manualPostingAllowed: boolean;
  isControlAccount: boolean;
  controlSubledgerKind: string | null;
  currencyCode: string | null;
  designation: string | null;
  balanceWatch: string | null;
  isMonetary: boolean | null;
}

function newAccountOf(body: Record<string, unknown>): NewAccount {
  const code = stringField(body, 'code', { required: true }) ?? '';
  if (!CODE_PATTERN.test(code)) throw invalidCode();
  const accountClass = enumOf(body.account_class, CLASSES);
  const usage = enumOf(body.usage, USAGES);
  const optionalEnum = (key: string, allowed: readonly string[]) =>
    body[key] === undefined || body[key] === null ? null : enumOf(body[key], allowed);
  return {
    code,
    name: nameOf(body.name),
    accountClass,
    usage,
    parentId:
      body.parent_account_id === undefined || body.parent_account_id === null
        ? null
        : uuidOf(body.parent_account_id),
    description: descriptionOf(body.description),
    isContraAccount:
      body.is_contra_account === undefined ? false : booleanOf(body.is_contra_account),
    manualPostingAllowed:
      body.manual_posting_allowed === undefined ? false : booleanOf(body.manual_posting_allowed),
    isControlAccount:
      body.is_control_account === undefined ? false : booleanOf(body.is_control_account),
    controlSubledgerKind: optionalEnum('control_subledger_kind', SUBLEDGER_KINDS),
    currencyCode:
      body.currency_code === undefined || body.currency_code === null
        ? null
        : currencyOf(body.currency_code),
    designation: optionalEnum('designation', DESIGNATIONS),
    balanceWatch: optionalEnum('balance_watch', WATCH_KINDS),
    isMonetary:
      body.is_monetary === undefined || body.is_monetary === null
        ? null
        : booleanOf(body.is_monetary),
  };
}

function createAccount(state: RunState, access: AccessContext, fields: NewAccount): FakeGlAccount {
  const chart = chartOf(state);
  if (chart.some((candidate) => isLive(candidate) && candidate.code === fields.code)) {
    throw duplicateCode();
  }
  const functional = access.organisation.baseCurrencyCode;
  if (
    fields.currencyCode === null &&
    (functional === '' || functional === FUNCTIONAL_UNAVAILABLE)
  ) {
    throw problem(
      409,
      'accounting.functional_currency_unavailable',
      'No functional currency is set.',
    );
  }
  const currency = fields.currencyCode ?? functional;
  if (!KNOWN_CURRENCIES.includes(currency)) throw currencyInvalid();
  requireDesignationShape(
    {
      ...fields,
      currencyCode: currency,
      isMonetary: fields.isMonetary ?? monetaryDefault(fields.accountClass, fields.designation),
    },
    functional,
  );
  requireBalanceWatchShape(fields);
  requireCurrency(fields.accountClass, currency, functional);
  const parent =
    fields.parentId === null
      ? null
      : requireParent(chart, null, fields.parentId, fields.accountClass);
  const isMonetary = fields.isMonetary ?? monetaryDefault(fields.accountClass, fields.designation);
  if (isMonetary && !monetaryByDefault(fields.accountClass)) throw monetaryInvalid();
  requireControl(chart, null, fields.isControlAccount, fields.controlSubledgerKind, currency);
  requireDesignation(chart, null, fields.designation);
  const now = new Date().toISOString();
  const account: FakeGlAccount = {
    id: randomUUID(),
    code: fields.code,
    name: fields.name,
    accountClass: fields.accountClass,
    usage: fields.usage,
    status: 'DRAFT',
    parentAccountId: parent?.id ?? null,
    description: fields.description,
    isContraAccount: fields.isContraAccount,
    manualPostingAllowed: fields.manualPostingAllowed,
    isControlAccount: fields.isControlAccount,
    controlSubledgerKind: fields.controlSubledgerKind,
    currencyCode: currency,
    designation: fields.designation,
    balanceWatch: fields.balanceWatch,
    isMonetary,
    statusReason: null,
    rowVersion: 1,
    createdBy: access.claims.userId,
    createdAt: now,
    updatedAt: now,
  };
  chart.push(account);
  recordAuditEvent(state, access, {
    entityType: 'GL_ACCOUNT',
    entityId: account.id,
    action: 'gl_account.create',
    reason: null,
    afterJson: JSON.stringify({ status: 'DRAFT' }),
  });
  return account;
}

/** The PATCH body's changes: a key absent or `null` is unchanged, except the clearable carriers. */
type Changes = Partial<
  Pick<
    FakeGlAccount,
    | 'code'
    | 'name'
    | 'usage'
    | 'manualPostingAllowed'
    | 'isControlAccount'
    | 'isMonetary'
    | 'currencyCode'
    | 'description'
    | 'parentAccountId'
    | 'controlSubledgerKind'
    | 'designation'
    | 'balanceWatch'
  >
>;

function changesOf(body: Record<string, unknown>): Changes {
  const changes: Changes = {};
  const present = (key: string) => body[key] !== undefined && body[key] !== null;
  if (present('code')) {
    if (typeof body.code !== 'string' || !CODE_PATTERN.test(body.code)) throw invalidCode();
    changes.code = body.code;
  }
  if (present('name')) changes.name = nameOf(body.name);
  if (present('usage')) changes.usage = enumOf(body.usage, USAGES);
  if (present('manual_posting_allowed')) {
    changes.manualPostingAllowed = booleanOf(body.manual_posting_allowed);
  }
  if (present('is_control_account')) changes.isControlAccount = booleanOf(body.is_control_account);
  if (present('is_monetary')) changes.isMonetary = booleanOf(body.is_monetary);
  if (body.currency_code === null) {
    throw validationFailed([
      { field: 'currency_code', code: 'NotNull', message: 'cannot be cleared' },
    ]);
  }
  if (present('currency_code')) changes.currencyCode = currencyOf(body.currency_code);
  // The carriers: an explicit null clears them, absent leaves them unchanged.
  if ('description' in body) changes.description = descriptionOf(body.description);
  if ('parent_account_id' in body) {
    changes.parentAccountId =
      body.parent_account_id === null ? null : uuidOf(body.parent_account_id);
  }
  if ('control_subledger_kind' in body) {
    changes.controlSubledgerKind =
      body.control_subledger_kind === null
        ? null
        : enumOf(body.control_subledger_kind, SUBLEDGER_KINDS);
  }
  if ('designation' in body) {
    changes.designation = body.designation === null ? null : enumOf(body.designation, DESIGNATIONS);
  }
  if ('balance_watch' in body) {
    changes.balanceWatch =
      body.balance_watch === null ? null : enumOf(body.balance_watch, WATCH_KINDS);
  }
  return changes;
}

const CHANGE_FIELDS = [
  'code',
  'name',
  'usage',
  'manualPostingAllowed',
  'isControlAccount',
  'isMonetary',
  'currencyCode',
  'description',
  'parentAccountId',
  'controlSubledgerKind',
  'designation',
  'balanceWatch',
] as const satisfies readonly (keyof FakeGlAccount)[];

/**
 * `ChartOfAccountsService.validateAmendment`, over the fields that actually change. A body that
 * changes nothing writes nothing and returns the account unchanged (§B.3).
 */
function amendAccount(
  state: RunState,
  access: AccessContext,
  account: FakeGlAccount,
  changes: Changes,
): boolean {
  const chart = chartOf(state);
  const next: FakeGlAccount = { ...account, ...changes };
  const changed = CHANGE_FIELDS.filter((field) => next[field] !== account[field]);
  if (changed.length === 0) return false;
  const only = (allowed: readonly string[]) => changed.every((field) => allowed.includes(field));

  if (account.status === 'DRAFT') {
    if (account.createdBy !== access.claims.userId) throw notTheMaker();
  } else if (account.status === 'ACTIVE') {
    if (changed.includes('parentAccountId')) {
      throw problem(
        409,
        'accounting.gl_account_position_frozen',
        'The account has a posted position.',
      );
    }
    if (!only(['name', 'description', 'isMonetary', 'balanceWatch'])) throw notAmendable();
  } else if (account.status === 'INACTIVE') {
    // Only releasing the control classification (contract §B.3).
    if (!only(['isControlAccount', 'controlSubledgerKind']) || next.isControlAccount) {
      throw notAmendable();
    }
  } else {
    throw notAmendable();
  }

  const hasChildren = chart.some((c) => c.parentAccountId === account.id && isLive(c));
  if (hasChildren && (changed.includes('code') || changed.includes('usage'))) {
    throw problem(
      422,
      'accounting.gl_account_structurally_immutable',
      'The code and usage are fixed while the account has children.',
    );
  }
  if (
    changed.includes('code') &&
    chart.some((c) => isLive(c) && c.id !== account.id && c.code === next.code)
  ) {
    throw duplicateCode();
  }
  requireDesignationShape(next, access.organisation.baseCurrencyCode);
  requireBalanceWatchShape(next);
  if (changed.includes('designation')) requireDesignation(chart, account, next.designation);
  if (changed.includes('isMonetary') && next.isMonetary && !monetaryByDefault(next.accountClass)) {
    throw monetaryInvalid();
  }
  if (changed.includes('currencyCode')) {
    requireCurrency(next.accountClass, next.currencyCode, access.organisation.baseCurrencyCode);
  }
  if (changed.includes('parentAccountId') && next.parentAccountId !== null) {
    requireParent(chart, account, next.parentAccountId, next.accountClass);
  }
  if (
    changed.some(
      (field) =>
        field === 'isControlAccount' ||
        field === 'controlSubledgerKind' ||
        field === 'currencyCode',
    )
  ) {
    requireControl(
      chart,
      account,
      next.isControlAccount,
      next.controlSubledgerKind,
      next.currencyCode,
    );
  }

  Object.assign(account, changes, {
    rowVersion: account.rowVersion + 1,
    updatedAt: new Date().toISOString(),
  });
  recordAuditEvent(state, access, {
    entityType: 'GL_ACCOUNT',
    entityId: account.id,
    action: 'gl_account.update',
    reason: null,
  });
  return true;
}

const LIST_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'ACTIVE', 'INACTIVE', 'CANCELLED'];
const LIST_CLASSES = ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'];

/** A page of the list: codes after `cursor`, the first `size`, a cursor on any full page. */
function pageOfAccounts(
  chart: readonly FakeGlAccount[],
  query: URLSearchParams,
): { items: FakeGlAccount[]; size: number } {
  const sizeParam = query.get('size');
  let size = DEFAULT_PAGE_SIZE;
  if (sizeParam !== null) {
    if (!/^-?[0-9]+$/.test(sizeParam)) {
      throw problem(400, 'invalid_parameter', 'The size must be a whole number.');
    }
    size = Number(sizeParam);
    if (size < 1 || size > 100) {
      throw problem(
        422,
        'accounting.gl_account_invalid_page_size',
        'The size must be from 1 to 100.',
      );
    }
  }
  const control = query.get('control');
  if (control !== null && control !== 'true' && control !== 'false') {
    throw problem(400, 'invalid_parameter', 'The control filter must be true or false.');
  }
  const cursor = query.get('cursor');
  if (cursor !== null && !CODE_PATTERN.test(cursor)) {
    throw problem(400, 'invalid_parameter', 'The cursor is not valid.');
  }
  const search = query.get('q')?.trim().toLowerCase();
  if (search !== undefined && (search.length < 1 || Array.from(search).length > 100)) {
    throw problem(400, 'invalid_parameter', 'The search text must be 1 to 100 characters.');
  }
  const filterOf = (name: string, allowed: readonly string[]) => {
    const value = query.get(name);
    if (value !== null && !allowed.includes(value)) {
      throw problem(400, 'invalid_parameter', `The ${name} filter is not valid.`);
    }
    return value;
  };
  const status = filterOf('status', LIST_STATUSES);
  const accountClass = filterOf('account_class', LIST_CLASSES);
  const usage = filterOf('account_usage', ['HEADER', 'POSTABLE']);
  const watch = filterOf('balance_watch', ['SUSPENSE', 'CLEARING']);
  const currency = query.get('currency_code');
  const listed = chart
    .filter((account) => isLive(account))
    .filter(
      ({ code, name }) =>
        search === undefined ||
        code.toLowerCase().startsWith(search) ||
        name.toLowerCase().includes(search),
    )
    .filter(
      (account) =>
        (status === null || account.status === status) &&
        (accountClass === null || account.accountClass === accountClass) &&
        (usage === null || account.usage === usage) &&
        (watch === null || account.balanceWatch === watch) &&
        (currency === null || account.currencyCode === currency),
    )
    .filter((account) => control === null || account.isControlAccount === (control === 'true'))
    .sort(byCode);
  const after = cursor === null ? listed : listed.filter((account) => account.code > cursor);
  return { items: after.slice(0, size), size };
}

function ancestry(state: RunState, account: FakeGlAccount): FakeGlAccount[] {
  return ancestorsOf(chartOf(state), account);
}

/** The `account_code` and `account_name` a journal's line carries. */
export function lineAccountWire(state: RunState, accountId: string) {
  const account = chartOf(state).find((candidate) => candidate.id === accountId);
  return { account_code: account?.code ?? '', account_name: account?.name ?? '' };
}

export function accountOr404(state: RunState, id: string): FakeGlAccount {
  const account = chartOf(state).find((candidate) => candidate.id === id);
  if (!account) throw notFound();
  return account;
}

function idParam(context: RouteContext): string {
  const id = context.params.account_id ?? '';
  if (!UUID.test(id)) throw problem(400, 'invalid_parameter', 'The account id is not valid.');
  return id;
}

const reasonOptional = (body: Record<string, unknown>): string | null =>
  stringField(body, 'reason', { required: false });

function reasonLengthCheck(reason: string | null, code: string): void {
  if (reason !== null && Array.from(reason).length > REASON_MAX) throw reasonTooLong(code);
}

/** A transition's required reason: absent or blank is refused with `code`. */
function requiredReason(reason: string | null, code: string): string {
  if (reason === null || reason.trim() === '') {
    throw problem(422, code, 'A reason is required for this change.');
  }
  return reason;
}

/** The schemes a class takes (`ClassificationScheme.appliesTo`). */
export function schemeAppliesTo(scheme: string, accountClass: string): boolean {
  if (scheme === 'EQUITY_COMPONENT') return accountClass === 'EQUITY';
  if (scheme === 'CASH_FLOW') return ['ASSET', 'LIABILITY', 'EQUITY'].includes(accountClass);
  return true;
}

/** The required schemes a postable account has no line in force for, given the lines it holds. */
export function unclassifiedSchemes(
  state: RunState,
  account: FakeGlAccount,
  lineIds: readonly string[],
  schemes = state.classification?.requiredSchemes ?? [],
): string[] {
  if (account.usage !== 'POSTABLE') return [];
  const held = (state.classification?.lines ?? []).filter(
    (line) => line.inForce && lineIds.includes(line.id),
  );
  return schemes.filter(
    (scheme) =>
      schemeAppliesTo(scheme, account.accountClass) && !held.some((line) => line.scheme === scheme),
  );
}

export function requireClassified(
  state: RunState,
  account: FakeGlAccount,
  lineIds = state.classification?.held[account.id] ?? [],
): void {
  if (unclassifiedSchemes(state, account, lineIds).length > 0) {
    throw problem(422, 'accounting.gl_account_unclassified', 'The account is not classified.');
  }
}

function requireStatus(account: FakeGlAccount, allowed: string): void {
  if (account.status !== allowed) throw transitionNotAllowed();
}

/** One of the five transitions: the route's gate, the record, then `act` (which checks and moves). */
function transition(
  verb: string,
  permission: string,
  act: (access: AccessContext, account: FakeGlAccount, reason: string | null) => void,
): Route {
  return route('POST', `/api/v1/accounting/gl-accounts/:account_id/${verb}`, async (context) => {
    const access = chartAccess(context);
    requireAuthority(access, [permission]);
    requirePermission(access, permission);
    const account = accountOr404(context.state, idParam(context));
    const raw = await readBody(context.req);
    const body = raw === undefined ? {} : objectBody(raw, ['reason']);
    const reason = reasonOptional(body);
    sendIdempotent(context, body, () => {
      act(access, account, reason);
      recordAuditEvent(context.state, access, {
        entityType: 'GL_ACCOUNT',
        entityId: account.id,
        action: `gl_account.${verb}`,
        reason,
      });
      return accountWire(access, account);
    });
  });
}

const moveTo = (account: FakeGlAccount, status: string, reason: string | null): void => {
  account.status = status;
  account.statusReason = reason;
  account.rowVersion += 1;
  account.updatedAt = new Date().toISOString();
};

export const glAccountRoutes: readonly Route[] = [
  route('GET', '/api/v1/accounting/gl-accounts', (context) => {
    const access = chartAccess(context);
    requireAuthority(access, ['gl_account.view']);
    const { items, size } = pageOfAccounts(chartOf(context.state), context.query);
    const last = items[items.length - 1];
    sendJson(context.res, 200, {
      items: items.map((account) => accountWire(access, account)),
      next_cursor: items.length === size && last !== undefined ? last.code : null,
      page_size: size,
    });
  }),

  route('GET', '/api/v1/accounting/gl-accounts/:account_id', (context) => {
    const access = chartAccess(context);
    requireAuthority(access, ['gl_account.view']);
    sendJson(context.res, 200, accountWire(access, accountOr404(context.state, idParam(context))));
  }),

  route('GET', '/api/v1/accounting/gl-accounts/:account_id/ancestry', (context) => {
    const access = chartAccess(context);
    requireAuthority(access, ['gl_account.view']);
    const account = accountOr404(context.state, idParam(context));
    sendJson(context.res, 200, {
      items: ancestry(context.state, account).map((row) => accountWire(access, row)),
    });
  }),

  route('POST', '/api/v1/accounting/gl-accounts', async (context) => {
    const access = chartAccess(context);
    requireAuthority(access, ['gl_account.create']);
    requirePermission(access, 'gl_account.create');
    const body = objectBody(await readBody(context.req), CREATE_KEYS);
    const fields = newAccountOf(body);
    sendIdempotent(
      context,
      body,
      () => {
        const created = createAccount(context.state, access, fields);
        context.res.setHeader('Location', `/api/v1/accounting/gl-accounts/${created.id}`);
        return accountWire(access, created);
      },
      201,
    );
  }),

  route('PATCH', '/api/v1/accounting/gl-accounts/:account_id', async (context) => {
    const access = chartAccess(context);
    requireAuthority(access, ['gl_account.update']);
    requirePermission(access, 'gl_account.update');
    const body = objectBody(await readBody(context.req), UPDATE_KEYS);
    const changes = changesOf(body);
    if (Object.keys(changes).length === 0) {
      throw problem(400, 'validation_failed', 'At least one field is required.');
    }
    const account = accountOr404(context.state, idParam(context));
    sendIdempotent(context, body, () => {
      amendAccount(context.state, access, account, changes);
      return accountWire(access, account);
    });
  }),

  transition('submit', 'gl_account.submit', (access, account, reason) => {
    requireStatus(account, 'DRAFT');
    reasonLengthCheck(reason, 'accounting.reason_too_long');
    if (account.createdBy !== access.claims.userId) throw notTheMaker();
    requireClassified(access.state, account);
    moveTo(account, 'PENDING_APPROVAL', reason);
    account.submittedBy = access.claims.userId;
  }),

  transition('approve', 'gl_account.approve', (access, account, reason) => {
    requireStatus(account, 'PENDING_APPROVAL');
    reasonLengthCheck(reason, 'accounting.reason_too_long');
    const actor = access.claims.userId;
    // Neither the author nor the latest submitter, and never without a recorded submission.
    if (
      account.createdBy === actor ||
      account.submittedBy === undefined ||
      account.submittedBy === actor
    ) {
      throw problem(403, 'accounting.gl_account_self_approval', 'You cannot approve this account.');
    }
    requireClassified(access.state, account);
    moveTo(account, 'ACTIVE', reason);
    account.approvedBy = actor;
  }),

  transition('reject', 'gl_account.approve', (_access, account, reason) => {
    requireStatus(account, 'PENDING_APPROVAL');
    const given = requiredReason(reason, 'accounting.gl_account_reason_required');
    reasonLengthCheck(given, 'accounting.reason_too_long');
    moveTo(account, 'DRAFT', given);
  }),

  transition('deactivate', 'gl_account.deactivate', (access, account, reason) => {
    requireStatus(account, 'ACTIVE');
    const given = requiredReason(reason, 'accounting.gl_account_reason_required');
    reasonLengthCheck(given, 'accounting.reason_too_long');
    if (account.approvedBy === access.claims.userId) {
      throw problem(
        403,
        'accounting.gl_account_self_approval',
        'You cannot deactivate this account.',
      );
    }
    if (account.designation !== null) throw designatedInUse(account.designation);
    if (chartOf(access.state).some((c) => c.parentAccountId === account.id && isLive(c))) {
      throw problem(409, 'accounting.gl_account_has_children', 'The account has child accounts.');
    }
    const mapped = mappingSetsOf(access.state).some(
      (set) => set.status === 'APPROVED' && Object.values(set.mappings).includes(account.id),
    );
    if (mapped) {
      throw problem(
        409,
        'accounting.gl_account_referenced_by_mapping_set',
        'An approved account mapping set uses this account.',
      );
    }
    moveTo(account, 'INACTIVE', given);
  }),

  transition('cancel', 'accounting_draft.cancel', (_access, account, reason) => {
    requireStatus(account, 'DRAFT');
    const given = requiredReason(reason, 'accounting.draft_cancel_reason_required');
    if (Array.from(given).length > REASON_MAX) {
      throw problem(422, 'accounting.draft_cancel_reason_too_long', 'The reason is too long.');
    }
    moveTo(account, 'CANCELLED', given);
  }),
];
