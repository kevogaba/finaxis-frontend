import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  TRAIL_MAX,
  advanceCursor,
  advanceCursorWithoutTrail,
  keysetPageSchema,
  parseCursorPaging,
  resetCursor,
  retreatCursor,
} from './cursor-paging';

function fresh(query = ''): URLSearchParams {
  return new URLSearchParams(query);
}

describe('cursor paging', () => {
  it('round-trips first, next, next, previous, previous back to the first page', () => {
    const params = fresh();

    advanceCursor(params, 'c1');
    advanceCursor(params, 'c2');
    expect(parseCursorPaging(params, 10).cursor).toBe('c2');

    retreatCursor(params);
    expect(parseCursorPaging(params, 10).cursor).toBe('c1');

    retreatCursor(params);
    expect(parseCursorPaging(params, 10)).toMatchObject({ cursor: null, trail: [] });
    expect(params.has('cursor')).toBe(false);
    expect(params.has('trail')).toBe(false);
  });

  it('keeps opaque cursors containing separators intact', () => {
    const opaque = 'a,b.c=d&e f';
    const params = fresh('entityType=USER');

    advanceCursor(params, opaque);
    expect(parseCursorPaging(params, 10).cursor).toBe(opaque);

    advanceCursor(params, `${opaque}=2`);
    retreatCursor(params);
    expect(parseCursorPaging(params, 10).cursor).toBe(opaque);
    expect(params.get('entityType')).toBe('USER');
  });

  it('drops the trail past the maximum so Previous returns to the first page', () => {
    const params = fresh();
    for (let step = 1; step <= TRAIL_MAX + 1; step += 1) {
      advanceCursor(params, `c${step}`);
    }

    expect(parseCursorPaging(params, 10)).toMatchObject({
      cursor: `c${TRAIL_MAX + 1}`,
      trail: [],
    });

    retreatCursor(params);
    expect(parseCursorPaging(params, 10).cursor).toBeNull();
  });

  it('flags a hand-edited trail that is not JSON and falls back to an empty trail', () => {
    const parsed = parseCursorPaging(fresh('cursor=c1&trail=not-json'), 10);
    expect(parsed).toMatchObject({ cursor: 'c1', trail: [], malformed: true });
  });

  it('flags a trail that is not an array of strings or is longer than the maximum', () => {
    expect(parseCursorPaging(fresh('trail=%7B%7D'), 10).malformed).toBe(true);
    expect(parseCursorPaging(fresh('trail=%5B1%5D'), 10).malformed).toBe(true);
    const long = JSON.stringify(Array.from({ length: TRAIL_MAX + 1 }, () => 'c'));
    expect(parseCursorPaging(fresh(`trail=${encodeURIComponent(long)}`), 10).malformed).toBe(true);
  });

  it('reads an allowed size and falls back to the default for any other', () => {
    expect(parseCursorPaging(fresh('size=30'), 10).size).toBe(30);
    expect(parseCursorPaging(fresh('size=7'), 10).size).toBe(10);
    expect(parseCursorPaging(fresh(), 20).malformed).toBe(false);
  });

  it('resets the cursor and trail together', () => {
    const params = fresh('cursor=c3&trail=%5B%22%22%2C%22c2%22%5D&size=20');
    resetCursor(params);
    expect(params.toString()).toBe('size=20');
  });

  it('parses a keyset page into camelCase fields', () => {
    const schema = keysetPageSchema(z.object({ id: z.string() }));
    expect(schema.parse({ items: [{ id: 'a' }], next_cursor: 'n1', page_size: 10 })).toEqual({
      items: [{ id: 'a' }],
      nextCursor: 'n1',
      pageSize: 10,
    });
    expect(schema.parse({ items: [], next_cursor: null, page_size: 20 })).toEqual({
      items: [],
      nextCursor: null,
      pageSize: 20,
    });
    expect(schema.safeParse({ items: [], next_cursor: null }).success).toBe(false);
  });
});

describe('advanceCursor idempotence', () => {
  it('does nothing when the URL is already on that cursor (a double click)', () => {
    const params = new URLSearchParams();
    advanceCursor(params, 'c1');
    const once = params.toString();
    advanceCursor(params, 'c1');
    expect(params.toString()).toBe(once);
  });
});

describe('advanceCursorWithoutTrail', () => {
  it('advanceCursorWithoutTrail sets the cursor and deletes any trail', () => {
    const params = new URLSearchParams('entityType=USER&cursor=c1&trail=%5B%22%22%5D');
    advanceCursorWithoutTrail(params, 'c2');
    expect(params.get('cursor')).toBe('c2');
    expect(params.has('trail')).toBe(false);
    expect(params.get('entityType')).toBe('USER');
  });

  it('a second call with the same cursor changes nothing', () => {
    const params = new URLSearchParams('size=20');
    advanceCursorWithoutTrail(params, 'c1');
    const once = params.toString();
    advanceCursorWithoutTrail(params, 'c1');
    expect(params.toString()).toBe(once);
  });
});
