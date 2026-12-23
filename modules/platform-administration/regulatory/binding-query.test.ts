import { describe, expect, it } from 'vitest';
import { bindingListApiPath, parseBindingListQuery } from './binding-query';

const TENANT = '22222222-2222-4222-8222-222222222222';

describe('parseBindingListQuery', () => {
  it('reads a page and a permitted size, else the defaults', () => {
    expect(parseBindingListQuery(new URLSearchParams('page=2&size=20'))).toEqual({
      page: 2,
      size: 20,
    });
    expect(parseBindingListQuery(new URLSearchParams('page=-1&size=7'))).toEqual({
      page: 0,
      size: 10,
    });
  });
});

describe('bindingListApiPath', () => {
  it('names the tenant and pages the list', () => {
    expect(bindingListApiPath(TENANT, { page: 1, size: 10 })).toBe(
      `/api/v1/platform/tenants/${TENANT}/regulatory-bindings?page=1&size=10`,
    );
  });
  it('filters by status only for the pending check, which reads one row', () => {
    expect(bindingListApiPath(TENANT, { page: 0, size: 1, status: 'PENDING_APPROVAL' })).toBe(
      `/api/v1/platform/tenants/${TENANT}/regulatory-bindings?page=0&size=1&status=PENDING_APPROVAL`,
    );
  });
});
