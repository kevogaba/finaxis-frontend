import { problem } from './http.mts';

/** `ApiKeysetPage<T>` on the wire (contract §A.2): no total and no page number. */
export interface KeysetPage<T> {
  items: T[];
  next_cursor: string | null;
  page_size: number;
}

/** `FINAXIS_PAGINATION_MAX_PAGE_SIZE` and the default (contract §A.2). */
export const KEYSET_MAX_PAGE_SIZE = 100;
export const KEYSET_DEFAULT_PAGE_SIZE = 25;

/** The message the accounting routes give for a cursor they cannot parse (contract §A.8). */
const CURSOR_INVALID = 'The cursor is not valid.';

/**
 * Encodes the offset of the next item as an opaque base64url cursor. The real cursors differ per
 * route (a code, a uuid, a sealed token); the fake only needs one that a client must send back
 * unchanged and that a hand-edit breaks.
 */
function encodeCursor(offset: number): string {
  return Buffer.from(String(offset), 'utf8').toString('base64url');
}

/** The offset a cursor carries, or `null` when it is not one this fake issued. Canonical only:
 * the decoded value must re-encode to the same text, so a padded or altered cursor is refused. */
function decodeCursor(cursor: string): number | null {
  if (!/^[A-Za-z0-9_-]+$/.test(cursor)) {
    return null;
  }
  const text = Buffer.from(cursor, 'base64url').toString('utf8');
  if (!/^(0|[1-9][0-9]*)$/.test(text) || encodeCursor(Number(text)) !== cursor) {
    return null;
  }
  return Number(text);
}

/**
 * One keyset page of `items`, read from the query's `cursor` and `size`. A malformed cursor is
 * `400 invalid_parameter` ("The cursor is not valid."), and a `size` outside `1`-`100` is refused
 * the same way: the contract refuses rather than clamps, though each route names its own code,
 * so this fake uses the generic one. `cursorWhenFull` reproduces the full-page quirk of the chart and
 * manual-journal lists. Throws a `ProblemError` for either; the server renders it.
 */
export function keysetPage<T>(
  items: readonly T[],
  query: URLSearchParams,
  defaultSize: number = KEYSET_DEFAULT_PAGE_SIZE,
  options: { cursorWhenFull?: boolean } = {},
): KeysetPage<T> {
  const sizeParam = query.get('size');
  let pageSize = defaultSize;
  if (sizeParam !== null) {
    if (!/^[0-9]+$/.test(sizeParam)) {
      throw problem(400, 'invalid_parameter', 'The size must be a whole number.');
    }
    pageSize = Number(sizeParam);
    if (pageSize < 1 || pageSize > KEYSET_MAX_PAGE_SIZE) {
      throw problem(
        400,
        'invalid_parameter',
        `The size must be from 1 to ${String(KEYSET_MAX_PAGE_SIZE)}.`,
      );
    }
  }

  const cursorParam = query.get('cursor');
  let offset = 0;
  if (cursorParam !== null) {
    const decoded = decodeCursor(cursorParam);
    if (decoded === null) {
      throw problem(400, 'invalid_parameter', CURSOR_INVALID);
    }
    offset = decoded;
  }

  const slice = items.slice(offset, offset + pageSize);
  const end = offset + pageSize;
  return {
    items: [...slice],
    // `GET /gl-accounts` and `GET /manual-journals` return a cursor for any full page, so the page
    // after the last full one is empty (contract §A.2); the journal search and the ledger do not.
    next_cursor: (options.cursorWhenFull ? slice.length === pageSize : end < items.length)
      ? encodeCursor(end)
      : null,
    page_size: pageSize,
  };
}
