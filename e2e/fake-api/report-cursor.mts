import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * The sealed ledger cursor of the account ledger report (contract F.4; plan Assumption 7, R19).
 *
 * The token is `v1.<base64url payload>.<base64url HMAC-SHA256>`. The payload is the fields below joined
 * by `|` (the expiry sits before `recordedThrough`), and the MAC covers
 * `finaxis.accounting.ledger-cursor.v2.<payload>`. The cursor is integrity-protected, not confidential:
 * the payload is plain base64url. It binds the caller's organisation and actor, the account, the branch
 * (`-` for none) and the window, so a token is valid only for the page it was sealed for. `size` is not
 * sealed. The fake's secret is its own constant: no real key appears here.
 */

/** A cursor lives 30 minutes (`finaxis.accounting.ledger-cursor.ttl`). */
export const REPORT_CURSOR_TTL_SECONDS = 1800;

const PURPOSE = 'finaxis.accounting.ledger-cursor.v2';
const SECRET = 'finaxis-fake-ledger-cursor-secret';
const MAXIMUM_TOKEN_LENGTH = 4096;
const ABSENT_BRANCH = '-';
const TOKEN = /^v1\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/;
const FIELD_COUNT = 12;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const DECIMAL = /^-?\d+(\.\d+)?$/;

export interface LedgerCursorFields {
  organisationId: string;
  actorId: string;
  accountId: string;
  branchId: string | null;
  /** The window, ISO. */
  from: string;
  to: string;
  /** The last row of the page: its posting date (ISO) and line id. */
  afterDate: string;
  afterLineId: string;
  /** The running balances after that row, decimal strings (functional and account currency). */
  balance: string;
  ownBalance: string;
  /** The run's entry count when the page was read (the stale check's snapshot). */
  recordedThrough: number;
}

/** What a cursor must match to be honoured: the caller, the account, the branch and the window. */
export type LedgerCursorScope = Pick<
  LedgerCursorFields,
  'organisationId' | 'actorId' | 'accountId' | 'branchId' | 'from' | 'to'
>;

const macOf = (payload: string): string =>
  createHmac('sha256', SECRET).update(`${PURPOSE}.${payload}`).digest('base64url');

/** Seals a page's position into a token that expires 30 minutes after `nowSeconds`. */
export function sealLedgerCursor(
  fields: LedgerCursorFields,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): string {
  const expiresAt = nowSeconds + REPORT_CURSOR_TTL_SECONDS;
  const text = [
    fields.organisationId,
    fields.actorId,
    fields.accountId,
    fields.branchId ?? ABSENT_BRANCH,
    fields.from,
    fields.to,
    fields.afterDate,
    fields.afterLineId,
    fields.balance,
    fields.ownBalance,
    String(expiresAt),
    String(fields.recordedThrough),
  ].join('|');
  const payload = Buffer.from(text, 'utf8').toString('base64url');
  return `v1.${payload}.${macOf(payload)}`;
}

/**
 * The fields a token seals, when it is well formed, authentic, unexpired and sealed for `scope`; else
 * null. A forged, over-long, expired or foreign token is null, and the caller answers one fixed problem.
 */
export function openLedgerCursor(
  token: string,
  scope: LedgerCursorScope,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): LedgerCursorFields | null {
  if (token.length > MAXIMUM_TOKEN_LENGTH) return null;
  const match = TOKEN.exec(token);
  if (match === null) return null;
  const payload = match[1] ?? '';
  const signature = match[2] ?? '';

  const expected = Buffer.from(macOf(payload), 'utf8');
  const given = Buffer.from(signature, 'utf8');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  const parts = Buffer.from(payload, 'base64url').toString('utf8').split('|');
  if (parts.length !== FIELD_COUNT) return null;
  const at = (index: number): string => parts[index] ?? '';

  const expiresAt = Number(at(10));
  const recordedThrough = Number(at(11));
  if (!Number.isInteger(expiresAt) || nowSeconds > expiresAt) return null;
  if (!Number.isInteger(recordedThrough) || recordedThrough < 0) return null;

  const fields: LedgerCursorFields = {
    organisationId: at(0),
    actorId: at(1),
    accountId: at(2),
    branchId: at(3) === ABSENT_BRANCH ? null : at(3),
    from: at(4),
    to: at(5),
    afterDate: at(6),
    afterLineId: at(7),
    balance: at(8),
    ownBalance: at(9),
    recordedThrough,
  };
  if (
    !UUID.test(fields.organisationId) ||
    !UUID.test(fields.actorId) ||
    !UUID.test(fields.accountId) ||
    (fields.branchId !== null && !UUID.test(fields.branchId)) ||
    !ISO_DATE.test(fields.from) ||
    !ISO_DATE.test(fields.to) ||
    !ISO_DATE.test(fields.afterDate) ||
    !UUID.test(fields.afterLineId) ||
    !DECIMAL.test(fields.balance) ||
    !DECIMAL.test(fields.ownBalance)
  ) {
    return null;
  }

  const sameScope =
    fields.organisationId === scope.organisationId &&
    fields.actorId === scope.actorId &&
    fields.accountId === scope.accountId &&
    fields.branchId === scope.branchId &&
    fields.from === scope.from &&
    fields.to === scope.to;
  return sameScope ? fields : null;
}
