import { describe, expect, it } from 'vitest';
import {
  openingBatchListQueryString,
  parseOpeningBatchListQuery,
  parseOpeningLinePaging,
} from './opening-query';

describe('opening balance queries', () => {
  it('reads the status and page from the URL', () => {
    const query = parseOpeningBatchListQuery(new URLSearchParams('status=POSTED&page=2&size=20'));
    expect(query).toEqual({ status: 'POSTED', page: 2, size: 20 });
    expect(openingBatchListQueryString(query)).toBe('?status=POSTED&page=2&size=20');
  });

  it('drops an unknown status and an unknown page size', () => {
    expect(parseOpeningBatchListQuery(new URLSearchParams('status=OPEN&size=7'))).toEqual({
      page: 0,
      size: 10,
    });
  });

  it("pages the record's lines by 20", () => {
    expect(parseOpeningLinePaging(new URLSearchParams())).toEqual({ page: 0, size: 20 });
  });
});
