import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeFileProfile, FakeSettlementAccount } from '../state.mts';
import { UUID_PATTERN } from './business-calendar.mts';
import { makerCheckerRequired } from './settings.mts';

/**
 * The bank accounts, mobile money floats and cheque clearing accounts (platform #568, V113,
 * `SettlementAccountController`, `SettlementAccountChecks`). Mirrors the platform's status codes and
 * check order: the permission; the code, provider and number; the mapping set; the branch; the
 * settings; and last what its unique indexes refuse. The account number is only ever kept masked.
 */

const PATH = '/api/v1/tenant/settlement-accounts';
const VIEW = 'settlement_account.view';
const PROPOSE = 'settlement_account.propose';
const APPROVE = 'settlement_account.approve';
const KINDS = ['BANK', 'MOBILE_MONEY_FLOAT', 'CHEQUE_CLEARING'] as const;
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'CLOSED'];
const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;
const SETTINGS_KEYS = [
  ...['name', 'statement_profile_id', 'payout_profile_id', 'statement_expected'],
  ...['float_minimum', 'float_maximum'],
];

const refuse = (status: number, code: string, detail: string) =>
  problem(status, `payments.${code}`, detail);
const invalid = (detail: string) => refuse(422, 'settlement_account_invalid', detail);
const notValid = () => problem(400, 'validation_failed', 'Validation failed.');

const amountText = (amount: string | null, currency: string) =>
  amount &&
  Number(amount).toFixed(
    new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
      .maximumFractionDigits,
  );

const wire = (account: FakeSettlementAccount) => ({
  id: account.id,
  code: account.code,
  name: account.name,
  kind: account.kind,
  status: account.status,
  branch_id: account.branchId,
  currency_code: account.currencyCode,
  mapping_set_id: account.mappingSetId,
  gl_account_id: account.glAccountId,
  provider_code: account.providerCode,
  account_number_masked: account.accountNumberMasked,
  statement_profile_id: account.statementProfileId,
  payout_profile_id: account.payoutProfileId,
  statement_expected: account.statementExpected,
  float_minimum: amountText(account.floatMinimum, account.currencyCode),
  float_maximum: amountText(account.floatMaximum, account.currencyCode),
  proposed_by: account.proposedBy,
  proposed_at: account.proposedAt,
  decided_by: account.decidedBy,
  decided_at: account.decidedAt,
  decision_reason: account.decisionReason,
  self_approved: account.selfApproved,
  closed_by: account.closedBy,
  closed_at: account.closedAt,
  row_version: account.rowVersion,
});

const accountsOf = ({ state, organisation }: AccessContext) =>
  (state.settlementAccounts ??= []).filter((account) => account.organisationId === organisation.id);

function accountId({ params }: RouteContext): string {
  const id = params.settlement_account_id ?? '';
  if (!UUID_PATTERN.test(id)) {
    throw problem(400, 'invalid_parameter', 'Invalid settlement_account_id.');
  }
  return id;
}

function findAccount(access: AccessContext, id: string): FakeSettlementAccount {
  const account = accountsOf(access).find((candidate) => candidate.id === id);
  if (!account) throw problem(404, 'resource_not_found', 'Settlement account not found.');
  return account;
}

function reader(context: RouteContext): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  requirePermission(access, VIEW);
  return access;
}

function writer(context: RouteContext, permission: string): AccessContext {
  const access = requireContext(context);
  requireAuthority(access, [permission]);
  requireTenantContext(access);
  requirePermission(access, permission);
  return access;
}

type Settings = Pick<
  FakeSettlementAccount,
  | 'name'
  | 'statementProfileId'
  | 'payoutProfileId'
  | 'statementExpected'
  | 'floatMinimum'
  | 'floatMaximum'
>;

function settingsOf(body: Record<string, unknown>, expectedRequired: boolean): Settings {
  const amount = (key: string) => {
    const value = stringField(body, key, { required: false });
    if (value !== null && !AMOUNT.test(value)) throw notValid();
    return value;
  };
  const id = (key: string) => {
    const value = stringField(body, key, { required: false });
    if (value !== null && !UUID_PATTERN.test(value)) {
      throw problem(400, 'invalid_json', 'Malformed request body.');
    }
    return value;
  };
  const expected = body.statement_expected ?? null;
  if (expected === null ? expectedRequired : typeof expected !== 'boolean') throw notValid();
  return {
    name: stringField(body, 'name', { required: true }) ?? '',
    statementProfileId: id('statement_profile_id'),
    payoutProfileId: id('payout_profile_id'),
    statementExpected: expected === true,
    floatMinimum: amount('float_minimum'),
    floatMaximum: amount('float_maximum'),
  };
}

/** `SettlementAccountChecks.requireSettings`: at the proposal, the approval and every change. */
function requireSettings(access: AccessContext, settings: Settings): void {
  if (settings.name.trim() === '' || Array.from(settings.name).length > 200) {
    throw refuse(422, 'name_invalid', 'A name is 1 to 200 characters.');
  }
  const { floatMinimum: least, floatMaximum: most } = settings;
  const tooFine = [least, most].some(
    (value) => (value?.split('.')[1] ?? '').replace(/0+$/, '').length > 2,
  );
  if (tooFine || (least !== null && most !== null && Number(least) > Number(most))) {
    throw invalid('A float limit fits the currency, and the maximum is not below the minimum.');
  }
  if (settings.statementExpected && settings.statementProfileId === null) {
    throw invalid('A statement is expected only with a statement profile.');
  }
  const requireProfile = (id: string | null, kind: FakeFileProfile['kind']) => {
    if (id === null) return;
    const profile = access.state.fileProfiles?.find((candidate) => candidate.id === id);
    if (profile?.kind !== kind || profile.status !== 'ACTIVE') {
      throw refuse(422, 'file_profile_not_usable', `No active file profile of the kind ${kind}.`);
    }
  };
  requireProfile(settings.statementProfileId, 'STATEMENT');
  requireProfile(settings.payoutProfileId, 'PAYOUT_BATCH');
}

/** The account the set settles through. */
function ledgerOf({ state }: AccessContext, mappingSetId: string): string {
  const set = state.mappingSets?.find((candidate) => candidate.id === mappingSetId);
  if (!set) throw problem(404, 'accounting.mapping_set_not_found', 'Mapping set not found.');
  if (set.status !== 'APPROVED') {
    throw problem(409, 'accounting.mapping_set_not_approved', 'The set is not approved.');
  }
  const ledger = set.mappings.SETTLEMENT;
  if (ledger === undefined) {
    throw refuse(422, 'settlement_account_not_mapped', 'The set maps no settlement account.');
  }
  return ledger;
}

function requireActiveBranch({ state, organisation }: AccessContext, branchId: string): void {
  const branch = state.branches.find(
    ({ id, organisationId }) => id === branchId && organisationId === organisation.id,
  );
  if (branch?.status !== 'ACTIVE') {
    throw refuse(422, 'settlement_account_branch_not_active', 'The branch is not active.');
  }
}

/** The last four characters, or fewer so that half stays hidden. */
function masked(number: string): string {
  const shown = Math.min(4, Math.floor(number.length / 2));
  return '*'.repeat(number.length - shown) + number.slice(-shown);
}

function audit(access: AccessContext, account: FakeSettlementAccount, verb: string): void {
  recordAuditEvent(access.state, access, {
    entityType: 'SETTLEMENT_ACCOUNT',
    entityId: account.id,
    action: `settlement_account.${verb}`,
    reason: null,
    severity: 'HIGH',
  });
}

async function propose(context: RouteContext): Promise<void> {
  const body = objectBody(await readBody(context.req), [
    ...['code', 'kind', 'branch_id', 'mapping_set_id', 'provider_code', 'account_number'],
    ...SETTINGS_KEYS,
  ]);
  const settings = settingsOf(body, false);
  const text = (key: string) => stringField(body, key, { required: true }) ?? '';
  const [code, branchId, mappingSetId] = [text('code'), text('branch_id'), text('mapping_set_id')];
  const kind = KINDS.find((value) => value === body.kind);
  if (!kind || !UUID_PATTERN.test(branchId) || !UUID_PATTERN.test(mappingSetId)) {
    throw problem(400, 'invalid_json', 'Malformed request body.');
  }
  const provider = stringField(body, 'provider_code', { required: false });
  const number = stringField(body, 'account_number', { required: false });
  const access = writer(context, PROPOSE);
  sendIdempotent(
    context,
    body,
    () => {
      if (!/^[A-Z][A-Z0-9_]{0,39}$/.test(code)) {
        throw refuse(422, 'code_invalid', 'A code is 1 to 40 of A-Z, 0-9 and _.');
      }
      if (provider !== null && (provider.trim() === '' || provider.length > 40)) {
        throw invalid('A provider code is 1 to 40 characters.');
      }
      if (number !== null && !/^[A-Za-z0-9][A-Za-z0-9 /-]{2,32}[A-Za-z0-9]$/.test(number)) {
        throw invalid('An account number is 4 to 34 letters and digits.');
      }
      const glAccountId = ledgerOf(access, mappingSetId);
      requireActiveBranch(access, branchId);
      requireSettings(access, settings);
      const others = accountsOf(access);
      if (
        others.some(
          (other) =>
            ['PENDING', 'APPROVED'].includes(other.status) && other.glAccountId === glAccountId,
        )
      ) {
        throw refuse(409, 'settlement_account_gl_account_taken', 'The GL account is in use.');
      }
      if (
        others.some(
          (other) => !['REJECTED', 'WITHDRAWN'].includes(other.status) && other.code === code,
        )
      ) {
        throw refuse(409, 'settlement_account_code_taken', 'The code is taken.');
      }
      const account: FakeSettlementAccount = {
        ...settings,
        id: randomUUID(),
        organisationId: access.organisation.id,
        code,
        kind,
        status: 'PENDING',
        branchId,
        currencyCode: access.organisation.baseCurrencyCode,
        mappingSetId,
        glAccountId,
        providerCode: provider,
        accountNumberMasked: number === null ? null : masked(number),
        proposedBy: access.claims.userId,
        proposedAt: new Date().toISOString(),
        decidedBy: null,
        decidedAt: null,
        decisionReason: null,
        selfApproved: false,
        closedBy: null,
        closedAt: null,
        rowVersion: 0,
      };
      (access.state.settlementAccounts ??= []).push(account);
      audit(access, account, 'propose');
      return wire(account);
    },
    201,
  );
}

type Verb = 'approve' | 'reject' | 'withdraw';
const OUTCOMES = { approve: 'APPROVED', reject: 'REJECTED', withdraw: 'WITHDRAWN' } as const;

/** One decision. The proposer withdraws, never rejects, and approves only with the switch off. */
function decision(verb: Verb) {
  return async (context: RouteContext): Promise<void> => {
    const id = accountId(context);
    const body = objectBody(await readBody(context.req), verb === 'reject' ? ['reason'] : []);
    const reason = verb === 'reject' ? stringField(body, 'reason', { required: false }) : null;
    const access = writer(context, verb === 'withdraw' ? PROPOSE : APPROVE);
    sendIdempotent(context, body, () => {
      if (verb === 'reject' && (reason === null || reason.trim() === '')) {
        throw refuse(422, 'reason_required', 'A reason is required.');
      }
      if (reason !== null && Array.from(reason).length > 500) {
        throw refuse(422, 'reason_too_long', 'The reason is longer than 500 characters.');
      }
      const account = findAccount(access, id);
      if (account.status !== 'PENDING') {
        throw refuse(409, 'settlement_account_not_pending', 'The account is not pending.');
      }
      const isProposer = account.proposedBy === access.claims.userId;
      if (verb === 'withdraw' && !isProposer) {
        throw refuse(403, 'settlement_account_not_proposer', 'Only the proposer may withdraw it.');
      }
      const needsAnother =
        verb === 'reject' ||
        makerCheckerRequired(
          access.state,
          access.organisation.id,
          'require_maker_checker_for_settlement_accounts',
        );
      if (verb !== 'withdraw' && isProposer && needsAnother) {
        throw refuse(403, 'settlement_account_self_decision', 'The proposer may not decide it.');
      }
      if (verb === 'approve') {
        requireActiveBranch(access, account.branchId);
        requireSettings(access, account);
        ledgerOf(access, account.mappingSetId);
      }
      Object.assign(account, {
        status: OUTCOMES[verb],
        decidedBy: access.claims.userId,
        decidedAt: new Date().toISOString(),
        decisionReason: reason,
        selfApproved: verb === 'approve' && isProposer,
        rowVersion: account.rowVersion + 1,
      });
      audit(access, account, verb);
      return wire(account);
    });
  };
}

function approved(access: AccessContext, id: string): FakeSettlementAccount {
  const account = findAccount(access, id);
  if (account.status !== 'APPROVED') {
    throw refuse(409, 'settlement_account_not_approved', 'The account is not approved.');
  }
  return account;
}

async function updateSettings(context: RouteContext): Promise<void> {
  const id = accountId(context);
  const body = objectBody(await readBody(context.req), ['row_version', ...SETTINGS_KEYS]);
  const settings = settingsOf(body, true);
  if (typeof body.row_version !== 'number') throw notValid();
  const access = writer(context, PROPOSE);
  sendIdempotent(context, body, () => {
    const account = approved(access, id);
    if (account.rowVersion !== body.row_version) {
      throw refuse(409, 'settlement_account_stale', 'The account changed since it was read.');
    }
    requireSettings(access, settings);
    Object.assign(account, settings, { rowVersion: account.rowVersion + 1 });
    audit(access, account, 'update');
    return wire(account);
  });
}

async function close(context: RouteContext): Promise<void> {
  const id = accountId(context);
  const body = objectBody(await readBody(context.req), []);
  const access = writer(context, APPROVE);
  sendIdempotent(context, body, () => {
    const account = approved(access, id);
    Object.assign(account, {
      status: 'CLOSED',
      closedBy: access.claims.userId,
      closedAt: new Date().toISOString(),
      rowVersion: account.rowVersion + 1,
    });
    audit(access, account, 'close');
    return wire(account);
  });
}

export const settlementAccountRoutes: Route[] = [
  route('GET', PATH, (context) => {
    const { query, res } = context;
    const status = query.get('status');
    if (status !== null && !STATUSES.includes(status)) {
      throw problem(400, 'invalid_parameter', 'Invalid status.');
    }
    const rows = accountsOf(reader(context))
      .filter((account) => status === null || account.status === status)
      .sort((a, b) => a.code.localeCompare(b.code));
    sendJson(res, 200, pageOf(rows.map(wire), query));
  }),
  route('POST', PATH, propose),
  route('GET', `${PATH}/:settlement_account_id`, (context) => {
    const id = accountId(context);
    sendJson(context.res, 200, wire(findAccount(reader(context), id)));
  }),
  route('GET', `${PATH}/:settlement_account_id/float`, (context) => {
    const id = accountId(context);
    const account = findAccount(reader(context), id);
    const { floatMinimum: least, floatMaximum: most, currencyCode, balance = '0' } = account;
    const at = Number(balance);
    sendJson(context.res, 200, {
      settlement_account_id: id,
      currency_code: currencyCode,
      balance: at.toFixed(6),
      float_minimum: amountText(least, currencyCode),
      float_maximum: amountText(most, currencyCode),
      position:
        least !== null && at < Number(least)
          ? 'BELOW'
          : most !== null && at > Number(most)
            ? 'ABOVE'
            : 'WITHIN',
    });
  }),
  route('PUT', `${PATH}/:settlement_account_id/settings`, updateSettings),
  route('POST', `${PATH}/:settlement_account_id/approve`, decision('approve')),
  route('POST', `${PATH}/:settlement_account_id/reject`, decision('reject')),
  route('POST', `${PATH}/:settlement_account_id/withdraw`, decision('withdraw')),
  route('POST', `${PATH}/:settlement_account_id/close`, close),
];
