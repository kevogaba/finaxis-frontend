import { describe, expect, it } from 'vitest';
import { accountFixture, statedFixture } from './deposit-account-fixtures';
import { accountsApiPath, parseAccountQuery } from './deposit-account-query';
import {
  amountNow,
  amountStates,
  changesAccount,
  heldText,
  inOut,
  interestRouteText,
  monthlyText,
  opensFor,
  startMonths,
  totalHeld,
} from './deposit-account-rules';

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

describe('opensFor', () => {
  const holder = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });
  const member = { status: 'ACTIVE', homeBranchId: 'branch-1' };

  it('needs the code with its views, and an active member', () => {
    const views = ['member.view', 'savings.view', 'bosa_deposit.view'];
    expect(opensFor(holder(...views, 'savings.maintain'), member)).toEqual(['savings']);
    expect(opensFor(holder('savings.maintain'), member)).toEqual([]);
    const both = holder(...views, 'savings.maintain', 'bosa_deposit.maintain');
    expect(opensFor(both, member)).toHaveLength(2);
    expect(opensFor(both, { ...member, status: 'SUSPENDED' })).toEqual([]);
    expect(changesAccount(both, 'savings', accountFixture({ status: 'FROZEN' }))).toBe(true);
    expect(changesAccount(both, 'savings', accountFixture({ status: 'CLOSED' }))).toBe(false);
  });
});

describe('startMonths', () => {
  it('runs from this month to the same one a year later', () => {
    const months = startMonths('2026-12-31');
    expect(months).toHaveLength(13);
    expect(months[0]).toEqual({ value: '2026-12-01', label: 'December 2026' });
    expect(months[1]?.value).toBe('2027-01-01');
    expect(months[12]?.value).toBe('2027-12-01');
  });
});

describe('monthly amounts', () => {
  const amount = (id: string, from: string) => ({
    id,
    from,
    amount: '3000.00',
    currencyCode: 'KES',
    createdAt: '2026-01-05T09:00:00Z',
    createdBy: null,
  });
  // As the platform lists them: the latest month first, and the last stated first within it.
  const listed = [
    amount('later', '01-10-2026'),
    amount('later-replaced', '01-10-2026'),
    amount('now', '01-09-2026'),
    amount('now-replaced', '01-09-2026'),
    amount('earlier', '01-02-2026'),
  ];

  it('counts the last one stated for the newest month that has begun', () => {
    const now = amountNow(listed, '2026-09-30');
    expect(now?.id).toBe('now');
    expect(amountStates(listed, now, '2026-09-30')).toEqual([
      'later',
      'replaced',
      'now',
      'replaced',
      'earlier',
    ]);
    expect(amountNow(listed.slice(0, 2), '2026-09-30')).toBeNull();
  });

  it('falls back to what the by-laws ask', () => {
    const least = { minimumMonthlyDeposit: { amount: '2000', currency: 'KES' } };
    expect(plain(monthlyText(amount('a', '01-09-2026'), least))).toBe(
      'KES 3,000.00 since September 2026',
    );
    expect(plain(monthlyText(null, least))).toBe('KES 2,000.00, the least in the by-laws');
    expect(monthlyText(null, { minimumMonthlyDeposit: null })).toBe('None agreed');
    expect(monthlyText(null, null)).toBe('As the by-laws say');
  });
});
