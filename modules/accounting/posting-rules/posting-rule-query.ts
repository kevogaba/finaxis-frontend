import { parseCursorPaging } from '@/lib/api/cursor-paging';

export const DEFAULT_RULE_PAGE_SIZE = 20;

/** The platform's event code pattern. Anything else is refused by the list too (400). */
export const EVENT_CODE_PATTERN = /^[A-Z][A-Z0-9_]{0,63}$/;

export interface PostingRulesQuery {
  cursor: string | null;
  size: number;
  /** The exact event code, or `null` for every rule. */
  eventCode: string | null;
  /** The URL's event code can't be one, so it isn't sent and the field says so. */
  eventCodeInvalid: boolean;
  /** The `trail` in the URL was not a bounded JSON string array; the list shows a note. */
  malformed: boolean;
}

/** URL → rule list query. The event code is matched whole; small letters are raised. */
export function parsePostingRulesQuery(params: URLSearchParams): PostingRulesQuery {
  const paging = parseCursorPaging(params, DEFAULT_RULE_PAGE_SIZE);
  const typed = (params.get('event_code') ?? '').trim().toUpperCase();
  const valid = EVENT_CODE_PATTERN.test(typed);
  return {
    cursor: paging.malformed ? null : paging.cursor,
    size: paging.size,
    eventCode: valid ? typed : null,
    eventCodeInvalid: typed !== '' && !valid,
    malformed: paging.malformed,
  };
}
