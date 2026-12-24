import { randomUUID } from 'node:crypto';
import {
  requireAuthority,
  requireContext,
  requirePermission,
  requireTenantContext,
} from '../access.mts';
import type { AccessContext } from '../access.mts';
import { recordAuditEvent } from '../audit-log.mts';
import { objectBody, pageOf, problem, readBody, sendJson, UUID } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeAdoption, FakeGlAccount, RunState } from '../state.mts';
import { chartOf } from './gl-accounts.mts';

/**
 * Chart templates and their adoption by a tenant (`ChartTemplateController`,
 * `ChartTemplateAdoptionController`; platform #523 at `d157449`). A run has a template only in the
 * `chart-template-*` scenarios (`RunState.chartTemplates`): one, of 27 accounts.
 *
 * Not modelled: a tenant without a pack, a template of another pack, retired, not yet effective or
 * of more than 500 accounts, and one that disagrees with the pack's reporting lines.
 */

const VIEW = 'gl_account.view';
const ADOPT = 'chart_template.adopt';
const APPROVE = 'chart_template.approve';
const STATUSES: readonly string[] = ['PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'WITHDRAWN'];
const REASON_MAX = 500;

export const CHART_TEMPLATE_ID = 'c7000000-0000-4000-8000-000000000001';
/** One template of the Tanzanian tier 3A pack (`REGULATORY_PACKS`). */
export const CHART_TEMPLATE = {
  id: CHART_TEMPLATE_ID,
  pack_id: '18000000-0000-4000-8000-000000000001',
  code: 'SACCO-GENERIC',
  version_number: 1,
  name: 'Generic SACCO chart (provisional)',
  status: 'ACTIVE',
  effective_from: '01-01-2026',
};

interface Special {
  control?: string;
  designation?: string;
  watch?: string;
  contra?: boolean;
  cashFlow?: string;
}
type Seed = readonly [
  code: string,
  parent: string | null,
  accountClass: string,
  en: string,
  sw: string,
  special?: Special,
];

/** Parents first. An account that another one names as its parent is a header. */
const ACCOUNTS: readonly Seed[] = [
  ['1000', null, 'ASSET', 'Assets', 'Mali'],
  ['1100', '1000', 'ASSET', 'Cash and bank', 'Fedha na benki'],
  [
    '1110',
    '1100',
    'ASSET',
    'Cash in tills',
    'Fedha kaunta',
    { control: 'TELLER_CASH', cashFlow: 'CF_CASH' },
  ],
  ['1120', '1100', 'ASSET', 'Bank current accounts', 'Akaunti za benki', { cashFlow: 'CF_CASH' }],
  [
    '1130',
    '1100',
    'ASSET',
    'Mobile money clearing',
    'Pesa za simu',
    { watch: 'CLEARING', cashFlow: 'CF_CASH' },
  ],
  ['1200', '1000', 'ASSET', 'Loans to members', 'Mikopo kwa wanachama'],
  [
    '1210',
    '1200',
    'ASSET',
    'Loan principal',
    'Mkopo halisi',
    { control: 'LOAN_PRINCIPAL', cashFlow: 'CF_LOANS' },
  ],
  [
    '1220',
    '1200',
    'ASSET',
    'Interest receivable',
    'Riba inayodaiwa',
    { control: 'ACCRUED_INTEREST_RECEIVABLE', cashFlow: 'CF_LOANS' },
  ],
  [
    '1290',
    '1200',
    'ASSET',
    'Allowance for loan losses',
    'Tengo la hasara ya mikopo',
    { contra: true, cashFlow: 'CF_LOANS' },
  ],
  ['1300', '1000', 'ASSET', 'Property and equipment', 'Mali na vifaa', { cashFlow: 'CF_ASSETS' }],
  ['2000', null, 'LIABILITY', 'Liabilities', 'Madeni'],
  [
    '2100',
    '2000',
    'LIABILITY',
    'Member savings',
    'Akiba za wanachama',
    { control: 'SAVINGS_DEPOSITS', cashFlow: 'CF_SAVINGS' },
  ],
  [
    '2200',
    '2000',
    'LIABILITY',
    'Interest payable',
    'Riba ya kulipa',
    { control: 'ACCRUED_INTEREST_PAYABLE', cashFlow: 'CF_SAVINGS' },
  ],
  [
    '2300',
    '2000',
    'LIABILITY',
    'Unidentified receipts',
    'Mapokezi yasiyotambuliwa',
    { watch: 'SUSPENSE', cashFlow: 'CF_PAYABLES' },
  ],
  ['3000', null, 'EQUITY', 'Equity', 'Mtaji'],
  [
    '3100',
    '3000',
    'EQUITY',
    'Member share capital',
    'Hisa za wanachama',
    { control: 'SHARE_CAPITAL' },
  ],
  [
    '3200',
    '3000',
    'EQUITY',
    'Retained earnings',
    'Faida iliyobakizwa',
    { designation: 'RETAINED_EARNINGS' },
  ],
  [
    '3300',
    '3000',
    'EQUITY',
    'Statutory reserve',
    'Akiba ya kisheria',
    { designation: 'STATUTORY_RESERVE' },
  ],
  ['4000', null, 'INCOME', 'Income', 'Mapato'],
  ['4100', '4000', 'INCOME', 'Interest on loans', 'Riba ya mikopo', { cashFlow: 'CF_INTEREST' }],
  ['4200', '4000', 'INCOME', 'Loan fees', 'Ada za mikopo', { cashFlow: 'CF_INTEREST' }],
  [
    '4900',
    '4000',
    'INCOME',
    'FX rounding',
    'Tofauti ya kubadili fedha',
    { designation: 'FX_ROUNDING', cashFlow: 'CF_INTEREST' },
  ],
  ['5000', null, 'EXPENSE', 'Expenses', 'Matumizi'],
  ['5100', '5000', 'EXPENSE', 'Interest on savings', 'Riba ya akiba', { cashFlow: 'CF_EXPENSES' }],
  ['5200', '5000', 'EXPENSE', 'Staff costs', 'Gharama za wafanyakazi', { cashFlow: 'CF_EXPENSES' }],
  ['5300', '5000', 'EXPENSE', 'Office costs', 'Gharama za ofisi', { cashFlow: 'CF_EXPENSES' }],
  ['5400', '5000', 'EXPENSE', 'Loan loss expense', 'Hasara ya mikopo', { cashFlow: 'CF_LOANS' }],
];
export const CHART_TEMPLATE_SIZE = ACCOUNTS.length;

const HEADERS = new Set(ACCOUNTS.map(([, parent]) => parent));
const isMonetary = (accountClass: string) => ['ASSET', 'LIABILITY'].includes(accountClass);
const manual = (code: string, special: Special) =>
  !HEADERS.has(code) &&
  special.control === undefined &&
  !['RETAINED_EARNINGS', 'STATUTORY_RESERVE'].includes(special.designation ?? '');

const accountWire = (
  [code, parent, accountClass, en, sw, special = {}]: Seed,
  index: number,
  languages: readonly string[],
) => ({
  account_code: code,
  parent_code: parent,
  account_class: accountClass,
  usage: HEADERS.has(code) ? 'HEADER' : 'POSTABLE',
  is_contra_account: special.contra ?? false,
  manual_posting_allowed: manual(code, special),
  is_monetary: isMonetary(accountClass),
  control_subledger_kind: special.control ?? null,
  designation: special.designation ?? null,
  balance_watch: special.watch ?? null,
  names: Object.fromEntries(languages.map((code) => [code, code === 'sw' ? sw : en])),
  classifications:
    special.cashFlow === undefined ? {} : { CASH_FLOW: { CASH_FLOW: special.cashFlow } },
  sort_order: index + 1,
});

/** The template's accounts, named in `languages`. */
export const templateAccounts = (languages: readonly string[]) =>
  ACCOUNTS.map((account, index) => accountWire(account, index, languages));

const adoptionWire = (adoption: FakeAdoption) => ({
  id: adoption.id,
  chart_template_id: adoption.templateId,
  language_code: adoption.languageCode,
  status: adoption.status,
  account_count: adoption.accountCount,
  status_reason: adoption.statusReason,
  created_by: adoption.createdBy,
  created_at: adoption.createdAt,
  decided_by: adoption.decidedBy,
  decided_at: adoption.decidedAt,
});

const adoptionsOf = (state: RunState): FakeAdoption[] => state.chartTemplates?.adoptions ?? [];

/** An offset page whose bad `page` or `size` is a 422, as every accounting history page. */
export function historyPage<T>(items: readonly T[], query: URLSearchParams) {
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

function accessFor(context: RouteContext, code: string): AccessContext {
  const access = requireContext(context);
  requireTenantContext(access);
  requireAuthority(access, [code]);
  return access;
}

function idParam(context: RouteContext): string {
  const id = context.params.id ?? '';
  if (!UUID.test(id)) throw problem(400, 'invalid_parameter', 'The id is not valid.');
  return id.toLowerCase();
}

export const templateNotFound = () =>
  problem(404, 'accounting.chart_template_not_found', 'The chart template does not exist.');

function requireLanguage(state: RunState, language: string): void {
  if (!state.chartTemplates?.languages.includes(language)) {
    throw problem(
      422,
      'accounting.chart_template_language_unavailable',
      'The template is not available in that language.',
    );
  }
}

function requireEmptyChart(state: RunState): void {
  if (chartOf(state).some((account) => account.status !== 'CANCELLED')) {
    throw problem(
      409,
      'accounting.chart_not_empty',
      'A template is adopted only before the chart has an account.',
    );
  }
}

function createAccounts(state: RunState, adoption: FakeAdoption, checker: string): void {
  const ids = new Map<string, string>();
  const at = new Date().toISOString();
  const created = ACCOUNTS.map(
    ([code, parent, accountClass, en, sw, special = {}]): FakeGlAccount => {
      const id = randomUUID();
      ids.set(code, id);
      return {
        id,
        code,
        name: adoption.languageCode === 'sw' ? sw : en,
        accountClass,
        usage: HEADERS.has(code) ? 'HEADER' : 'POSTABLE',
        status: 'ACTIVE',
        parentAccountId: parent === null ? null : (ids.get(parent) ?? null),
        description: null,
        isContraAccount: special.contra ?? false,
        manualPostingAllowed: manual(code, special),
        isControlAccount: special.control !== undefined,
        controlSubledgerKind: special.control ?? null,
        currencyCode: 'KES',
        designation: special.designation ?? null,
        balanceWatch: special.watch ?? null,
        isMonetary: isMonetary(accountClass),
        statusReason: null,
        rowVersion: 2,
        createdBy: adoption.createdBy,
        submittedBy: adoption.createdBy,
        approvedBy: checker,
        createdAt: at,
        updatedAt: at,
      };
    },
  );
  state.glAccounts = [...chartOf(state), ...created];
}

const TEMPLATES = '/api/v1/accounting/chart-templates';
const ADOPTIONS = '/api/v1/accounting/chart-template-adoptions';

/** Approve, reject or withdraw. The reason is checked before the lookup, as the service does. */
function decision(
  verb: string,
  code: string,
  status: string,
  act: (access: AccessContext, adoption: FakeAdoption) => void,
): Route {
  return route('POST', `${ADOPTIONS}/:id/${verb}`, async (context) => {
    const access = accessFor(context, code);
    const id = idParam(context);
    const raw = await readBody(context.req);
    const body = verb === 'reject' && raw !== undefined ? objectBody(raw, ['reason']) : {};
    requirePermission(access, code);
    let reason: string | null = null;
    if (verb === 'reject') {
      if (typeof body.reason !== 'string' || body.reason.trim() === '') {
        throw problem(
          422,
          'accounting.chart_template_adoption_reason_required',
          'Rejecting an adoption requires a reason.',
        );
      }
      reason = body.reason;
      if (Array.from(reason).length > REASON_MAX) {
        throw problem(422, 'accounting.reason_too_long', 'The reason is too long.');
      }
    }
    sendIdempotent(context, body, () => {
      const adoption = adoptionsOf(context.state).find((candidate) => candidate.id === id);
      if (!adoption) {
        throw problem(
          404,
          'accounting.chart_template_adoption_not_found',
          'The adoption does not exist.',
        );
      }
      if (adoption.status !== 'PENDING_APPROVAL') {
        throw problem(
          409,
          'accounting.chart_template_adoption_not_pending',
          'The adoption is no longer awaiting approval.',
        );
      }
      act(access, adoption);
      adoption.status = status;
      adoption.statusReason = reason;
      adoption.decidedBy = access.claims.userId;
      adoption.decidedAt = new Date().toISOString();
      recordAuditEvent(context.state, access, {
        entityType: 'CHART_TEMPLATE_ADOPTION',
        entityId: adoption.id,
        action: `chart_template.${verb}`,
        reason: null,
      });
      return adoptionWire(adoption);
    });
  });
}

function requireOther(access: AccessContext, adoption: FakeAdoption): void {
  if (adoption.createdBy === access.claims.userId) {
    throw problem(
      403,
      'accounting.chart_template_adoption_self_approval',
      'The person who requested the adoption cannot decide it.',
    );
  }
}

export const chartTemplateRoutes: readonly Route[] = [
  route('GET', TEMPLATES, (context) => {
    const access = accessFor(context, VIEW);
    requirePermission(access, VIEW);
    const offered = context.state.chartTemplates === undefined ? [] : [CHART_TEMPLATE];
    sendJson(context.res, 200, historyPage(offered, context.query));
  }),

  route('GET', `${TEMPLATES}/:id/accounts`, (context) => {
    const access = accessFor(context, VIEW);
    const id = idParam(context);
    const language = context.query.get('language_code');
    if (language === null) {
      throw problem(400, 'missing_parameter', 'The language_code parameter is required.');
    }
    requirePermission(access, VIEW);
    historyPage([], context.query);
    if (context.state.chartTemplates === undefined || id !== CHART_TEMPLATE.id)
      throw templateNotFound();
    requireLanguage(context.state, language);
    const page = historyPage(templateAccounts([language]), context.query);
    sendJson(context.res, 200, page);
  }),

  route('GET', ADOPTIONS, (context) => {
    const access = accessFor(context, VIEW);
    const status = context.query.get('status');
    if (status !== null && !STATUSES.includes(status)) {
      throw problem(400, 'invalid_parameter', 'Invalid status.');
    }
    requirePermission(access, VIEW);
    // Seeded and appended oldest first; the platform lists the newest first.
    const adoptions = adoptionsOf(context.state)
      .filter((adoption) => status === null || adoption.status === status)
      .reverse();
    const page = historyPage(adoptions, context.query);
    sendJson(context.res, 200, { ...page, items: page.items.map(adoptionWire) });
  }),

  route('GET', `${ADOPTIONS}/:id`, (context) => {
    const access = accessFor(context, VIEW);
    const id = idParam(context);
    requirePermission(access, VIEW);
    const adoption = adoptionsOf(context.state).find((candidate) => candidate.id === id);
    if (!adoption) {
      throw problem(
        404,
        'accounting.chart_template_adoption_not_found',
        'The adoption does not exist.',
      );
    }
    sendJson(context.res, 200, adoptionWire(adoption));
  }),

  route('POST', ADOPTIONS, async (context) => {
    const access = accessFor(context, ADOPT);
    const body = objectBody(await readBody(context.req), ['chart_template_id', 'language_code']);
    const { chart_template_id: templateId, language_code: language } = body;
    if (typeof templateId !== 'string' || !UUID.test(templateId)) {
      throw problem(400, 'invalid_json', 'Malformed request body.');
    }
    if (typeof language !== 'string' || language.trim() === '' || language.length > 16) {
      throw problem(400, 'validation_failed', 'Validation failed.', [
        { field: 'language_code', code: 'Size', message: 'size must be between 1 and 16' },
      ]);
    }
    requirePermission(access, ADOPT);
    sendIdempotent(
      context,
      body,
      () => {
        const { state } = context;
        const templates = state.chartTemplates;
        if (templates === undefined || templateId.toLowerCase() !== CHART_TEMPLATE.id) {
          throw templateNotFound();
        }
        requireLanguage(state, language);
        requireEmptyChart(state);
        if (
          templates.adoptions.some((one) => ['PENDING_APPROVAL', 'APPROVED'].includes(one.status))
        ) {
          throw problem(
            409,
            'accounting.chart_template_adoption_exists',
            'The organisation already has an open or approved adoption.',
          );
        }
        const created: FakeAdoption = {
          id: randomUUID(),
          templateId: CHART_TEMPLATE.id,
          languageCode: language,
          status: 'PENDING_APPROVAL',
          accountCount: null,
          statusReason: null,
          createdBy: access.claims.userId,
          createdAt: new Date().toISOString(),
          decidedBy: null,
          decidedAt: null,
        };
        templates.adoptions.push(created);
        recordAuditEvent(state, access, {
          entityType: 'CHART_TEMPLATE_ADOPTION',
          entityId: created.id,
          action: 'chart_template.adopt',
          reason: null,
        });
        context.res.setHeader('Location', `${ADOPTIONS}/${created.id}`);
        return adoptionWire(created);
      },
      201,
    );
  }),

  decision('approve', APPROVE, 'APPROVED', (access, adoption) => {
    requireOther(access, adoption);
    requireLanguage(access.state, adoption.languageCode);
    requireEmptyChart(access.state);
    createAccounts(access.state, adoption, access.claims.userId);
    adoption.accountCount = ACCOUNTS.length;
  }),

  decision('reject', APPROVE, 'REJECTED', requireOther),

  decision('withdraw', ADOPT, 'WITHDRAWN', (access, adoption) => {
    if (adoption.createdBy !== access.claims.userId) {
      throw problem(
        403,
        'accounting.chart_template_adoption_not_the_maker',
        'Only the person who requested the adoption may withdraw it.',
      );
    }
  }),
];
