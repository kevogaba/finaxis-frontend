import { z } from 'zod';
import { parsePaging } from './paging';

/** Cursors kept on the trail before it is dropped; Previous then returns to the first page. */
export const TRAIL_MAX = 20;

export interface CursorState {
  /** The opaque cursor of the current page, or `null` for the first page. */
  cursor: string | null;
  /** Cursors of the pages before this one; the first entry is `''` (the first page). */
  trail: readonly string[];
  size: number;
}

export interface CursorPage<T> {
  items: readonly T[];
  nextCursor: string | null;
  pageSize: number;
}

const trailSchema = z.array(z.string()).max(TRAIL_MAX);

function readTrail(params: URLSearchParams): { trail: string[]; malformed: boolean } {
  const raw = params.get('trail');
  if (raw === null) return { trail: [], malformed: false };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { trail: [], malformed: true };
  }
  const parsed = trailSchema.safeParse(json);
  return parsed.success ? { trail: parsed.data, malformed: false } : { trail: [], malformed: true };
}

/** Reads the cursor state from the URL; a `trail` that is not a bounded JSON string array is `malformed`. */
export function parseCursorPaging(
  params: URLSearchParams,
  defaultSize: number,
): CursorState & { malformed: boolean } {
  const { trail, malformed } = readTrail(params);
  const cursor = params.get('cursor');
  return {
    cursor: cursor === '' ? null : cursor,
    trail,
    size: parsePaging(params, defaultSize).size,
    malformed,
  };
}

/** Moves to the page `nextCursor` starts, pushing the current cursor (`''` for the first page) onto the trail. */
export function advanceCursor(params: URLSearchParams, nextCursor: string): void {
  // A double click builds on the pending query, which is already on this cursor: no second push.
  if (params.get('cursor') === nextCursor) return;
  const { trail } = readTrail(params);
  const grown = [...trail, params.get('cursor') ?? ''];
  params.set('cursor', nextCursor);
  params.set('trail', JSON.stringify(grown.length > TRAIL_MAX ? [] : grown));
}

/**
 * Moves to the page `nextCursor` starts without a trail: the URL keeps one token (R7), so Previous
 * is not a step back but a return to the first page. Idempotent, as `advanceCursor` is.
 */
export function advanceCursorWithoutTrail(params: URLSearchParams, nextCursor: string): void {
  params.set('cursor', nextCursor);
  params.delete('trail');
}

/** Pops the trail: back to the previous page, or to the first page when the popped entry is `''` or none is left. */
export function retreatCursor(params: URLSearchParams): void {
  const { trail } = readTrail(params);
  const previous = trail[trail.length - 1];
  if (previous === undefined || previous === '') {
    resetCursor(params);
    return;
  }
  params.set('cursor', previous);
  params.set('trail', JSON.stringify(trail.slice(0, -1)));
}

/** Drops the cursor and trail, returning the list to its first page. */
export function resetCursor(params: URLSearchParams): void {
  params.delete('cursor');
  params.delete('trail');
}

/** A keyset page (`{ items, next_cursor, page_size }`) with camelCase fields. */
export function keysetPageSchema<T extends z.ZodType>(item: T) {
  return z
    .object({
      items: z.array(item),
      next_cursor: z.string().nullable(),
      page_size: z.number().int(),
    })
    .transform((page) => ({
      items: page.items,
      nextCursor: page.next_cursor,
      pageSize: page.page_size,
    }));
}
