import { describe, expect, it } from 'vitest';
import { accountFixture, statedFixture } from './deposit-account-fixtures';
import { accountsApiPath, parseAccountQuery } from './deposit-account-query';
import { heldText, inOut, interestRouteText, totalHeld } from './deposit-account-rules';

const plain = (text: string | null) => text?.replace(/\u00a0/g, ' ') ?? null;
const ID = '60000000-0000-4000-8000-000000000002';

describe('parseAccountQuery', () => {
  it('sends a number as typed and names the product as its family does', () => {
    const query = parseAccountQuery(
      'bosa',
      new URLSearchParams({ number: ' GF-000001 ', product_id: ID, status: 'FROZEN' }),
    );
    expect(accountsApiPath('bosa', query)).toBe(
      `/api/v1/deposits/bosa-accounts?number=GF-000001&bosa_product_id=${ID}&status=FROZEN&page=0&size=20`,
    );
  });

  it('drops what the platform would refuse', () => {
    const query = (family: 'bosa' | 'savings') =>
      parseAccountQuery(
        family,
        new URLSearchParams({ number: ' ', product_id: 'x', branch_id: 'y', status: 'DORMANT' }),
      );
    const nothing = { number: undefined, productId: undefined, branchId: undefined };
    // Member deposits never go dormant.
    expect(query('bosa')).toMatchObject({ ...nothing, status: undefined });
    expect(query('savings')).toMatchObject({ ...nothing, status: 'DORMANT' });
    expect(
      parseAccountQuery('bosa', new URLSearchParams({ number: 'x'.repeat(101) })).number,
    ).toBeUndefined();
  });
});

describe('heldText', () => {
  it('is what the balance has that can not be used, and nothing when there is none', () => {
    expect(plain(heldText(accountFixture({ availableBalance: '4000.50' })))).toBe('KES 19,999.50');
    expect(heldText(accountFixture())).toBeNull();
  });
});

describe('inOut', () => {
  it('puts a signed amount in its own column', () => {
    const paid = inOut('500.00', 'KES');
    expect([plain(paid.in), paid.out]).toEqual(['KES 500.00', null]);
    const left = inOut('-20000.00', 'KES');
    expect([left.in, plain(left.out)]).toEqual([null, 'KES 20,000.00']);
  });
});

describe('interestRouteText', () => {
  it("names the member's own choice, or what the by-laws say", () => {
    expect(interestRouteText('CASH', null)).not.toMatch(/by-laws/);
    expect(interestRouteText(null, null)).toBe('As the by-laws say');
    expect(interestRouteText(null, { depositInterestRoute: 'SAVINGS' })).toMatch(
      /^As the by-laws say \([a-z]/,
    );
    // By-laws that name no route add the money to the deposits (`SocietyPolicy`).
    expect(interestRouteText(null, { depositInterestRoute: null })).toBe(
      interestRouteText(null, { depositInterestRoute: 'DEPOSITS' }),
    );
  });
});

describe('totalHeld', () => {
  it('adds up only when every account is there and in one currency', () => {
    const accounts = [statedFixture('100.10'), statedFixture('200.20')];
    expect(plain(totalHeld(accounts, true))).toBe('KES 300.30');
    expect(totalHeld(accounts, false)).toBeNull();
    expect(
      totalHeld([statedFixture('1.00'), statedFixture('2.00', { currencyCode: 'USD' })], true),
    ).toBeNull();
    expect(totalHeld([], true)).toBeNull();
  });
});
