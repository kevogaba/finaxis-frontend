import { randomUUID } from 'node:crypto';
import type { AccessContext } from '../access.mts';
import { objectBody, pageOf, problem, readBody, sendJson, stringField } from '../http.mts';
import { compareDecimals, decimalsOf, withDecimals } from '../decimals.mts';
import { sendIdempotentWith } from '../idempotency.mts';
import { wireOfIso } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeCoreCapital } from '../state.mts';
import {
  decideLending,
  decisionWire,
  lendingReader,
  lendingWriter,
  notFound,
  proposedBy,
  refuse,
  statedReason,
  today,
} from './loan-products.mts';
import type { LendingVerb } from './loan-products.mts';

/** The core capital figures (platform #606, V138, `CoreCapitalController`). One waits at a time, and an
 * approval replaces the approved figure of the same date only. */

const FIGURES = '/api/v1/tenant/core-capital-figures';
const FIGURE = `${FIGURES}/:figure_id`;
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED'];

const figuresOf = ({ state, organisation }: AccessContext) =>
  (state.coreCapital ?? []).filter((figure) => figure.organisationId === organisation.id);

function findFigure(access: AccessContext, id: string | undefined): FakeCoreCapital {
  const figure = figuresOf(access).find((row) => row.id === id);
  if (!figure) throw notFound();
  return figure;
}

const figureWire = (figure: FakeCoreCapital) => ({
  id: figure.id,
  as_of: wireOfIso(figure.asOf),
  amount: figure.amount,
  currency_code: figure.currencyCode,
  source_note: figure.sourceNote,
  decision: decisionWire(figure.decision),
  row_version: figure.rowVersion,
});

const changeWire = ({ id, decision, rowVersion }: FakeCoreCapital) => ({
  id,
  status: decision.status,
  row_version: rowVersion,
});

const propose = async (context: RouteContext): Promise<void> => {
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['as_of', 'amount', 'source_note']);
  const asOf = stringField(body, 'as_of', { required: true }) ?? '';
  const amount = stringField(body, 'amount', { required: true }) ?? '';
  const note = (stringField(body, 'source_note', { required: true }) ?? '').trim();
  if (!/^\d{2}-\d{2}-\d{4}$/.test(asOf) || !/^\d{1,17}(\.\d{1,6})?$/.test(amount)) {
    throw problem(400, 'malformed_request', 'The request body is malformed.');
  }
  const access = lendingWriter(context, 'core_capital.propose');
  sendIdempotentWith(context, raw, () => {
    const iso = asOf.split('-').reverse().join('-');
    if (iso > today(access)) {
      throw refuse('as_of_in_future', 'The date is after the business date.', 422, 'as_of');
    }
    const currencyCode = access.organisation.baseCurrencyCode;
    const digits =
      new Intl.NumberFormat('en', { style: 'currency', currency: currencyCode }).resolvedOptions()
        .maximumFractionDigits ?? 2;
    if (compareDecimals(amount, '0') === 0 || decimalsOf(amount) > digits) {
      throw refuse('field_invalid', 'The amount is not one of the currency.', 422, 'amount');
    }
    if (note === '' || note.length > 500) {
      throw refuse('field_invalid', 'The note is 1 to 500 characters.', 422, 'source_note');
    }
    if (figuresOf(access).some(({ decision }) => decision.status === 'PENDING')) {
      throw refuse('pending_exists', 'Another figure is pending.', 409);
    }
    const figure: FakeCoreCapital = {
      id: randomUUID(),
      organisationId: access.organisation.id,
      asOf: iso,
      amount: withDecimals(amount, digits),
      currencyCode,
      sourceNote: note,
      decision: proposedBy(access.claims.userId),
      rowVersion: 0,
    };
    access.state.coreCapital = [...(access.state.coreCapital ?? []), figure];
    return { status: 201, body: changeWire(figure) };
  });
};

const decision = (verb: LendingVerb) => async (context: RouteContext) => {
  const raw = await readBody(context.req);
  const reason = statedReason(raw, verb);
  const access = lendingWriter(
    context,
    verb === 'withdraw' ? 'core_capital.propose' : 'core_capital.approve',
  );
  sendIdempotentWith(context, raw ?? {}, () => {
    const figure = findFigure(access, context.params.figure_id);
    decideLending(access, figure.decision, verb, {
      reason,
      switchKey: 'require_maker_checker_for_core_capital',
      before: () => {
        const replaced = figuresOf(access).find(
          (row) => row.asOf === figure.asOf && row.decision.status === 'APPROVED',
        );
        if (!replaced) return;
        replaced.decision.status = 'SUPERSEDED';
        replaced.rowVersion += 1;
      },
    });
    figure.rowVersion += 1;
    return { status: 200, body: changeWire(figure) };
  });
};

export const coreCapitalRoutes: Route[] = [
  route('GET', FIGURES, (context) => {
    const access = lendingReader(context, 'core_capital.view');
    const status = context.query.get('status');
    if (status !== null && !STATUSES.includes(status)) {
      throw problem(400, 'invalid_parameter', 'A request parameter is invalid.');
    }
    const rows = figuresOf(access)
      .filter((figure) => status === null || figure.decision.status === status)
      .sort((a, b) => b.asOf.localeCompare(a.asOf))
      .map(figureWire);
    sendJson(context.res, 200, pageOf(rows, context.query));
  }),
  route('POST', FIGURES, propose),
  route('GET', FIGURE, (context) => {
    const access = lendingReader(context, 'core_capital.view');
    sendJson(context.res, 200, figureWire(findFigure(access, context.params.figure_id)));
  }),
  route('POST', `${FIGURE}/approve`, decision('approve')),
  route('POST', `${FIGURE}/reject`, decision('reject')),
  route('POST', `${FIGURE}/withdraw`, decision('withdraw')),
];
