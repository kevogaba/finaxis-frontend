import { describe, expect, it } from 'vitest';
import { accountListApiPath, parseAccountQuery } from './settlement-account-query';

describe('the accounts list query', () => {
  it('keeps what the platform takes and drops the rest', () => {
    const query = parseAccountQuery(new URLSearchParams('status=CLOSED&page=2&size=50'));
    expect(accountListApiPath(query)).toBe(
      '/api/v1/tenant/settlement-accounts?status=CLOSED&page=2&size=50',
    );
    const odd = parseAccountQuery(new URLSearchParams('status=OPEN&page=-1'));
    expect(odd.status).toBeUndefined();
    expect(odd.page).toBe(0);
  });
});
