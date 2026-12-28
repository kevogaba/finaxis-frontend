import { randomUUID } from 'node:crypto';
import { objectBody, pageOf, problem, readBody, stringField } from '../http.mts';
import type { Violation } from '../http.mts';
import { sendIdempotent } from '../idempotency.mts';
import { sendNamed } from '../named.mts';
import { atStorageScale } from '../ledger.mts';
import { route } from '../router.mts';
import type { Route, RouteContext } from '../router.mts';
import type { FakeBalanceWatchThreshold } from '../state.mts';
import {
  authorise,
  enumParam,
  invalidJson,
  newestFirst,
  pathId,
  ratesAccess,
  requirePageBounds,
  requireReason,
} from './exchange-rates.mts';

/**
 * Balance-watch thresholds (`BalanceWatchThresholdController`, completion contract). Six routes, all
 * tenant-wide, read with `gl_account.view`. Approving one supersedes the approved one of its kind,
 * which keeps its own decision; there is no retire route and no kind filter. Zero is a valid amount.
 *
 * Not modelled (the fake's limits): `posting_retries_exhausted`, `system_actor_refused`.
 */

const THRESHOLDS = '/api/v1/accounting/balance-watch-thresholds';
const STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'WITHDRAWN', 'SUPERSEDED'] as const;
const KINDS = ['SUSPENSE', 'CLEARING'] as const;
const AMOUNT = /^\d{1,17}(\.\d{1,6})?$/;

const thresholdWire = (row: FakeBalanceWatchThreshold) => ({
  id: row.id,
  watch_kind: row.watchKind,
  threshold_amount: row.amount,
  status: row.status,
  proposed_by: row.proposedBy,
  proposed_at: row.proposedAt,
  decided_by: row.decidedBy,
  decided_at: row.decidedAt,
  decision_reason: row.decisionReason,
  row_version: row.rowVersion,
});

const refused = (status: number, suffix: string) =>
  problem(status, `accounting.balance_watch_threshold_${suffix}`, 'The act was refused.');

function thresholdOr404(context: RouteContext, id: string): FakeBalanceWatchThreshold {
  const row = (context.state.balanceWatchThresholds ?? []).find((entry) => entry.id === id);
  if (!row) throw refused(404, 'not_found');
  return row;
}

async function proposeThreshold(context: RouteContext): Promise<void> {
  const access = ratesAccess(context);
  const raw = await readBody(context.req);
  const body = objectBody(raw, ['watch_kind', 'threshold_amount']);
  const kindText = stringField(body, 'watch_kind', { required: false });
  const amount = stringField(body, 'threshold_amount', { required: false });
  const watchKind = KINDS.find((kind) => kind === kindText);
  if (kindText !== null && watchKind === undefined) throw invalidJson();
  const violations: Violation[] = [];
  if (watchKind === undefined) {
    violations.push({ field: 'watch_kind', code: 'NotNull', message: 'must not be null' });
  }
  if (amount === null) {
    violations.push({ field: 'threshold_amount', code: 'NotNull', message: 'must not be null' });
  } else if (!AMOUNT.test(amount)) {
    violations.push({ field: 'threshold_amount', code: 'Pattern', message: 'is not valid' });
  }
  if (watchKind === undefined || amount === null || violations.length > 0) {
    throw problem(400, 'validation_failed', 'Validation failed.', violations);
  }
  authorise(access, 'balance_watch_threshold.propose');
  sendIdempotent(
    context,
    raw,
    () => {
      const stored = (context.state.balanceWatchThresholds ??= []);
      if (stored.some((row) => row.status === 'PENDING' && row.watchKind === watchKind)) {
        throw refused(409, 'pending');
      }
      const created: FakeBalanceWatchThreshold = {
        id: randomUUID(),
        watchKind,
        amount: atStorageScale(amount),
        status: 'PENDING',
        proposedBy: access.claims.userId,
        proposedAt: new Date().toISOString(),
        decidedBy: null,
        decidedAt: null,
        decisionReason: null,
        rowVersion: 0,
      };
      stored.push(created);
      context.res.setHeader('Location', `${THRESHOLDS}/${created.id}`);
      return thresholdWire(created);
    },
    201,
  );
}

function decideThreshold(verb: 'approve' | 'reject' | 'withdraw'): Route {
  const code = `balance_watch_threshold.${verb === 'withdraw' ? 'propose' : 'approve'}`;
  return route('POST', `${THRESHOLDS}/:threshold_id/${verb}`, async (context) => {
    const access = ratesAccess(context);
    const id = pathId(context, 'threshold_id');
    const raw = await readBody(context.req);
    const reason =
      verb === 'reject'
        ? stringField(objectBody(raw, ['reason']), 'reason', { required: false })
        : null;
    authorise(access, code);
    sendIdempotent(context, raw ?? {}, () => {
      const decisionReason =
        verb === 'reject' ? requireReason(reason, 'balance_watch_threshold') : null;
      const row = thresholdOr404(context, id);
      if (row.status !== 'PENDING') throw refused(409, 'not_pending');
      const isProposer = row.proposedBy === access.claims.userId;
      if (verb === 'withdraw' && !isProposer) throw refused(403, 'not_the_proposer');
      if (verb !== 'withdraw' && isProposer) throw refused(403, 'self_approval');
      if (verb === 'approve') {
        const replaced = (context.state.balanceWatchThresholds ?? []).find(
          (other) => other.status === 'APPROVED' && other.watchKind === row.watchKind,
        );
        if (replaced) {
          replaced.status = 'SUPERSEDED';
          replaced.rowVersion += 1;
        }
      }
      row.status = verb === 'approve' ? 'APPROVED' : verb === 'reject' ? 'REJECTED' : 'WITHDRAWN';
      row.decidedBy = access.claims.userId;
      row.decidedAt = new Date().toISOString();
      row.decisionReason = decisionReason;
      row.rowVersion += 1;
      return thresholdWire(row);
    });
  });
}

export const balanceWatchThresholdRoutes: readonly Route[] = [
  route('GET', THRESHOLDS, (context) => {
    const access = ratesAccess(context);
    const status = enumParam(context.query, 'status', STATUSES);
    authorise(access, 'gl_account.view');
    requirePageBounds(context.query);
    const matching = (context.state.balanceWatchThresholds ?? []).filter(
      (row) => status === null || row.status === status,
    );
    sendNamed(context, pageOf(newestFirst(matching).map(thresholdWire), context.query));
  }),
  route('POST', THRESHOLDS, proposeThreshold),
  route('GET', `${THRESHOLDS}/:threshold_id`, (context) => {
    const access = ratesAccess(context);
    const id = pathId(context, 'threshold_id');
    authorise(access, 'gl_account.view');
    sendNamed(context, thresholdWire(thresholdOr404(context, id)));
  }),
  decideThreshold('approve'),
  decideThreshold('reject'),
  decideThreshold('withdraw'),
];
