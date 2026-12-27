import { objectBody, pageOf, problem, readBody, sendJson, stringField, UUID } from '../http.mts';
import type { Violation } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeReportingLine, RunState } from '../state.mts';
import {
  authorise,
  enumParam,
  invalidJson,
  pathId,
  ratesAccess,
  requirePageBounds,
} from './exchange-rates.mts';
import {
  accountOr404,
  chartOf,
  notAmendable,
  notTheMaker,
  requireClassified,
  schemeAppliesTo,
  unclassifiedSchemes,
} from './gl-accounts.mts';

/**
 * Account classification (`ClassificationController`, `GlAccountClassificationController`; completion
 * contract, section 11). Every tenant has a pack in force; it has lines only in the classification
 * scenarios, as at the platform's pin (no pack has any yet).
 *
 * Not modelled (the fake's limits): a tenant without a pack (`classification_pack_missing`),
 * `system_actor_refused`, a replaced line shown as its successor.
 */

const SCHEMES = ['CASH_FLOW', 'EQUITY_COMPONENT', 'RETURN_LINE'] as const;
const CODE = /^[A-Z][A-Z0-9_]{0,63}$/;
const ACCOUNT = '/api/v1/accounting/gl-accounts/:account_id/classifications';
const ROOT = '/api/v1/accounting/classifications';

const linesOf = (state: RunState): readonly FakeReportingLine[] =>
  state.classification?.lines ?? [];
const schemeOrder = (line: FakeReportingLine) => SCHEMES.findIndex((s) => s === line.scheme);

/** The account's lines, by scheme and form. */
function heldBy(state: RunState, accountId: string): FakeReportingLine[] {
  const ids = state.classification?.held[accountId] ?? [];
  return linesOf(state)
    .filter((line) => ids.includes(line.id))
    .sort(
      (a, b) => schemeOrder(a) - schemeOrder(b) || a.statementCode.localeCompare(b.statementCode),
    );
}

const EXPECTED = 'expected_reporting_line_ids';

/** The lines the caller read the account with, or null when it doesn't say. */
function expectedLines(raw: unknown): string[] | null {
  const ids = objectBody(raw, ['classifications', EXPECTED])[EXPECTED] ?? null;
  if (ids === null) return null;
  if (!Array.isArray(ids)) throw invalidJson();
  return ids.map((id: unknown) => {
    if (typeof id !== 'string' || !UUID.test(id)) throw invalidJson();
    return id.toLowerCase();
  });
}

/** The body's line ids, after its shape and each line's own checks. */
function wantedLines(raw: unknown): { scheme: string; statementCode: string; lineId: string }[] {
  const list = objectBody(raw, ['classifications', EXPECTED]).classifications;
  if (list !== undefined && list !== null && !Array.isArray(list)) throw invalidJson();
  const items: unknown[] | null = list ?? null;
  if (items === null || items.length > 50) {
    throw problem(400, 'validation_failed', 'Validation failed.', [
      {
        field: 'classifications',
        code: items === null ? 'NotNull' : 'Size',
        message: 'is not valid',
      },
    ]);
  }
  const violations: Violation[] = [];
  const wanted = items.map((item, index) => {
    const body = objectBody(item, ['scheme', 'statement_code', 'reporting_line_id']);
    const field = (name: string) => {
      const value = stringField(body, name, { required: false });
      if (value === null) {
        violations.push({
          field: `classifications[${index}].${name}`,
          code: 'NotNull',
          message: 'must not be null',
        });
      }
      return value ?? '';
    };
    const [scheme, statementCode, lineId] = [
      field('scheme'),
      field('statement_code'),
      field('reporting_line_id'),
    ];
    if (scheme !== '' && !SCHEMES.some((known) => known === scheme)) throw invalidJson();
    if (lineId !== '' && !UUID.test(lineId)) throw invalidJson();
    if (statementCode !== '' && !CODE.test(statementCode)) {
      violations.push({
        field: `classifications[${index}].statement_code`,
        code: 'Pattern',
        message: 'is not valid',
      });
    }
    return { scheme, statementCode, lineId };
  });
  if (violations.length > 0) {
    throw problem(400, 'validation_failed', 'Validation failed.', violations);
  }
  return wanted;
}

const refused = (code: string) =>
  problem(422, `accounting.${code}`, 'The classifications were refused.');

async function replaceClassifications(context: RouteContext): Promise<void> {
  const access = ratesAccess(context);
  const id = pathId(context, 'account_id');
  const raw = await readBody(context.req);
  const wanted = wantedLines(raw);
  const expected = expectedLines(raw);
  authorise(access, 'gl_account.update');
  sendIdempotent(context, raw, () => {
    const { state } = context;
    const account = accountOr404(state, id);
    if (!['DRAFT', 'ACTIVE', 'INACTIVE'].includes(account.status)) throw notAmendable();
    if (account.status === 'DRAFT' && account.createdBy !== access.claims.userId) {
      throw notTheMaker();
    }
    const held = heldBy(state, id).map((line) => line.id);
    if (
      expected !== null &&
      (new Set(expected).size !== held.length || held.some((line) => !expected.includes(line)))
    ) {
      throw problem(409, 'accounting.gl_account_classifications_changed', 'The lines changed.');
    }
    const keys = new Set(wanted.map((item) => `${item.scheme}|${item.statementCode}`));
    if (keys.size !== wanted.length) throw refused('classification_invalid');
    for (const item of wanted) {
      const line = linesOf(state).find((candidate) => candidate.id === item.lineId);
      if (
        !line?.inForce ||
        line.scheme !== item.scheme ||
        line.statementCode !== item.statementCode
      ) {
        throw refused('classification_line_invalid');
      }
      if (account.usage !== 'POSTABLE' || !schemeAppliesTo(item.scheme, account.accountClass)) {
        throw refused('classification_not_applicable');
      }
      // `requireNoEquityAsCash`.
      if (account.accountClass === 'EQUITY' && line.section === 'CASH') {
        throw refused('classification_not_applicable');
      }
    }
    const ids = wanted.map((item) => item.lineId);
    if (account.status !== 'DRAFT') requireClassified(state, account, ids);
    if (state.classification) state.classification.held[id] = ids;
    return heldBy(state, id).map((line) => ({
      scheme: line.scheme,
      statement_code: line.statementCode,
      reporting_line_id: line.id,
    }));
  });
}

export const classificationRoutes: readonly Route[] = [
  route('GET', ACCOUNT, (context) => {
    const access = ratesAccess(context);
    const id = pathId(context, 'account_id');
    authorise(access, 'gl_account.view');
    requirePageBounds(context.query);
    accountOr404(context.state, id);
    const rows = heldBy(context.state, id).map((line) => ({
      scheme: line.scheme,
      statement_code: line.statementCode,
      reporting_line_id: line.id,
      line_code: line.lineCode,
      labels: { en: line.label },
      in_force: line.inForce,
    }));
    sendJson(context.res, 200, pageOf(rows, context.query));
  }),
  route('PUT', ACCOUNT, replaceClassifications),
  route('GET', `${ROOT}/reporting-lines`, (context) => {
    const access = ratesAccess(context);
    const scheme = enumParam(context.query, 'scheme', SCHEMES);
    const form = context.query.get('statement_code');
    authorise(access, 'gl_account.view');
    requirePageBounds(context.query);
    const rows = linesOf(context.state)
      .filter(
        (line) =>
          line.inForce &&
          (scheme === null || line.scheme === scheme) &&
          (form === null || line.statementCode === form),
      )
      .map((line, index) => ({
        id: line.id,
        scheme: line.scheme,
        statement_code: line.statementCode,
        section: line.section,
        line_code: line.lineCode,
        parent_line_id: null,
        sign: 1,
        sort_order: index + 1,
        labels: { en: line.label },
        effective_from: '01-01-2026',
        effective_to: null,
      }));
    sendJson(context.res, 200, pageOf(rows, context.query));
  }),
  route('GET', `${ROOT}/requirements`, (context) => {
    authorise(ratesAccess(context), 'gl_account.view');
    sendJson(context.res, 200, {
      pack_bound: true,
      required_schemes: context.state.classification?.requiredSchemes ?? [],
    });
  }),
  route('GET', `${ROOT}/incomplete`, (context) => {
    const access = ratesAccess(context);
    const scheme = enumParam(context.query, 'scheme', SCHEMES);
    authorise(access, 'gl_account.view');
    requirePageBounds(context.query);
    const { state } = context;
    const rows = chartOf(state)
      .filter((account) => account.status === 'ACTIVE' || account.status === 'INACTIVE')
      .map((account) => ({
        account_id: account.id,
        code: account.code,
        name: account.name,
        account_class: account.accountClass,
        status: account.status,
        missing: unclassifiedSchemes(
          state,
          account,
          state.classification?.held[account.id] ?? [],
          scheme === null ? undefined : [scheme],
        ),
      }))
      .filter((row) => row.missing.length > 0);
    sendJson(context.res, 200, pageOf(rows, context.query));
  }),
];
