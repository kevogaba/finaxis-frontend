import { describe, expect, it } from 'vitest';
import {
  globalUserListApiPath,
  hasGlobalUserFilters,
  parseGlobalUserListQuery,
} from './global-user-query';

const ORG = '17000000-0000-4000-8000-0000000000ac';

describe('global user query', () => {
  it('defaults to newest first, ten to a page, with no filter', () => {
    const query = parseGlobalUserListQuery(new URLSearchParams());

    expect(query).toEqual({ page: 0, size: 10, sort: { by: 'createdAt', dir: 'DESC' } });
    expect(hasGlobalUserFilters(query)).toBe(false);
    expect(globalUserListApiPath(query)).toBe(
      '/api/v1/platform/users?sort_by=createdAt&sort_dir=DESC&page=0&size=10',
    );
  });

  it('builds the wire query from every URL parameter, the institution in lower case', () => {
    const query = parseGlobalUserListQuery(
      new URLSearchParams(
        `q=%20esi%20&userStatus=SUSPENDED&organisationId=${ORG.toUpperCase()}&sortBy=email&sortDir=DESC&page=2&size=20`,
      ),
    );

    expect(hasGlobalUserFilters(query)).toBe(true);
    expect(globalUserListApiPath(query)).toBe(
      `/api/v1/platform/users?q=esi&user_status=SUSPENDED&organisation_id=${ORG}&sort_by=email&sort_dir=DESC&page=2&size=20`,
    );
  });

  it('drops what the platform would refuse: an unknown status, institution, sort or size', () => {
    const query = parseGlobalUserListQuery(
      new URLSearchParams('userStatus=GONE&organisationId=x&sortBy=password&size=500&page=-1'),
    );

    expect(query).toEqual({ page: 0, size: 10, sort: { by: 'createdAt', dir: 'DESC' } });
  });

  it.each(['createdAt', 'username', 'displayName', 'email', 'userStatus'])(
    'sorts by %s',
    (field) => {
      expect(parseGlobalUserListQuery(new URLSearchParams(`sortBy=${field}`)).sort.by).toBe(field);
    },
  );

  it('keeps a search to 100 characters', () => {
    const query = parseGlobalUserListQuery(new URLSearchParams(`q=${'x'.repeat(150)}`));

    expect(query.q).toHaveLength(100);
  });
});
