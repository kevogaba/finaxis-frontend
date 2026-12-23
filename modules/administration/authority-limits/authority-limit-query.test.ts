import { describe, expect, it } from 'vitest';
import {
  authorityLimitListApiPath,
  DEFAULT_AUTHORITY_LIMIT_PAGE_SIZE,
  parseAuthorityLimitListQuery,
} from './authority-limit-query';

describe('authority limit list query', () => {
  it('defaults to the first page of ten, with no filters sent', () => {
    const query = parseAuthorityLimitListQuery(new URLSearchParams());
    expect(query).toEqual({ page: 0, size: DEFAULT_AUTHORITY_LIMIT_PAGE_SIZE });
    expect(authorityLimitListApiPath(query)).toBe('/api/v1/tenant/authority-limits?page=0&size=10');
  });

  it('keeps the valid filters from the URL and sends them as the wire names', () => {
    const query = parseAuthorityLimitListQuery(
      new URLSearchParams('subject=ROLE&act=JOURNAL_REVERSE&status=PENDING&page=2&size=20'),
    );
    expect(query).toEqual({
      subjectType: 'ROLE',
      operationClass: 'JOURNAL_REVERSE',
      status: 'PENDING',
      page: 2,
      size: 20,
    });
    expect(authorityLimitListApiPath(query)).toBe(
      '/api/v1/tenant/authority-limits?subject_type=ROLE&operation_class=JOURNAL_REVERSE&status=PENDING&page=2&size=20',
    );
  });

  it('drops an unknown filter value and an unlisted page size rather than sending them', () => {
    const query = parseAuthorityLimitListQuery(
      new URLSearchParams('subject=TEAM&act=JOURNAL_POST&status=EXPIRED&size=7&page=-3'),
    );
    expect(query).toEqual({ page: 0, size: DEFAULT_AUTHORITY_LIMIT_PAGE_SIZE });
  });
});
