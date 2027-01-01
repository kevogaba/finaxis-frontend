import { describe, expect, it } from 'vitest';
import {
  accessItems,
  compareRules,
  currentRules,
  interestItems,
  proposesProducts,
  rateRows,
  ratesSummary,
  rulesActs,
  rulesPath,
  ruleItems,
  viewsProducts,
} from './deposit-product-rules';
import { withoutComparison } from '@/modules/payments/proposal-acts';
import { rulesFixture, SAVINGS } from './deposit-product-fixtures';

const holder = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });
const valueOf = (items: { label: string; value: string }[], label: string) =>
  items.find((item) => item.label === label)?.value;

describe('the rates in words', () => {
  it('sums them up for a list', () => {
    const one = { ...SAVINGS, rateTiers: [{ from: '0', rate: '3.50' }] };
    expect(ratesSummary({ savings: SAVINGS }, 'ORDINARY')).toBe('2% to 4%, by balance');
    expect(ratesSummary({ savings: SAVINGS }, 'FIXED')).toBe('2% to 4%, by amount');
    expect(ratesSummary({ savings: one }, 'ORDINARY')).toBe('3.5%');
    expect(ratesSummary({ savings: { ...SAVINGS, rateTiers: [] } }, 'ORDINARY')).toBe(
      'No interest',
    );
    expect(ratesSummary({ savings: null }, 'MEMBER_DEPOSIT')).toBe('Declared each year');
  });

  it('says which balances each step is for', () => {
    expect(rateRows(SAVINGS.rateTiers, 'KES').map(({ balance }) => balance)).toEqual([
      expect.stringMatching(/^KES.0\.00 to below KES.50,000\.00$/),
      expect.stringMatching(/^KES.50,000\.00 and above$/),
    ]);
    expect(rateRows([{ from: '0', rate: '3' }], 'KES')).toEqual([
      { balance: 'Any balance', rate: '3%' },
    ]);
  });
});

describe('the rules in words', () => {
  it('leaves out what a product without interest does not have', () => {
    const none = rulesFixture({
      savings: { ...SAVINGS, interestPayment: 'NONE', rateTiers: [], tierMethod: null },
    });
    expect(interestItems(none)).toEqual([{ label: 'Paid', value: 'No interest' }]);
    expect(interestItems(rulesFixture({ savings: null }))[0]?.value).toBe('Declared each year');
  });

  it('names the months of holiday savings', () => {
    const holiday = (withdrawalsFrom: number | null, withdrawalsTo: number | null) =>
      valueOf(
        accessItems(
          rulesFixture({ savings: { ...SAVINGS, withdrawalsFrom, withdrawalsTo } }),
          'HOLIDAY',
        ),
        'Can be taken out',
      );
    expect(holiday(11, 12)).toBe('November to December');
    expect(holiday(12, 12)).toBe('In December');
    expect(holiday(null, null)).toBe('All year');
  });

  it('says how long a deposit runs and what is kept', () => {
    const term = {
      ...SAVINGS,
      termMonthsMin: 3,
      termMonthsMax: 24,
      earlyInterestPercent: '50.00',
    };
    const fixed = accessItems(rulesFixture({ savings: term }), 'FIXED');
    expect(fixed).toEqual([
      { label: 'How long it runs', value: '3 to 24 months' },
      { label: 'Interest kept when ended early', value: '50%' },
    ]);
    const call = { ...term, termMonthsMin: null, termMonthsMax: null, callNoticeDays: 7 };
    expect(
      valueOf(accessItems(rulesFixture({ savings: call }), 'CALL'), 'Notice before it is paid'),
    ).toBe('7 days');
  });

  it('says there is no charge where none is stated', () => {
    const items = accessItems(rulesFixture(), 'ORDINARY');
    expect(valueOf(items, 'Charge each month')).toBe('No charge');
    expect(valueOf(items, 'Withdrawals a month')).toBe('At most 4');
  });
});

describe('compareRules', () => {
  const name = () => 'Deposits (DEP)';
  it('shows what differs, and what only one of them has', () => {
    const after = rulesFixture({
      savings: { ...SAVINGS, rateTiers: [{ from: '0', rate: '5' }], dormancyMonths: 6 },
    });
    const { changes, same } = compareRules(rulesFixture(), after, 'ORDINARY', name);
    expect(changes.map(({ label }) => label)).toEqual([
      'Interest a year',
      'Goes dormant after',
      'A higher rate applies to',
    ]);
    expect(changes[2]).toMatchObject({ before: 'The whole balance', after: '—' });
    expect(changes.length + same.length).toBe(ruleItems(rulesFixture(), 'ORDINARY', '').length);
  });

  it('finds nothing when only the dates differ', () => {
    const later = rulesFixture({ effectiveFrom: '01-01-2027' });
    expect(compareRules(rulesFixture(), later, 'ORDINARY', name).changes).toEqual([]);
  });
});

describe('currentRules', () => {
  const old = rulesFixture({ id: 'old', status: 'SUPERSEDED', effectiveTo: '31-12-2026' });
  const later = rulesFixture({ id: 'later', effectiveFrom: '01-01-2027' });
  const waiting = rulesFixture({ id: 'waiting', status: 'PENDING', effectiveFrom: '01-02-2027' });

  it('keeps the older rules in force until the approved ones start', () => {
    const before = currentRules([waiting, later, old], '2026-12-31');
    expect(before.inForce?.id).toBe('old');
    expect(before.next?.id).toBe('later');
    expect(before.approved?.id).toBe('later');
    expect(before.pending?.id).toBe('waiting');
    const after = currentRules([waiting, later, old], '2027-01-01');
    expect(after.inForce?.id).toBe('later');
    expect(after.next).toBeNull();
  });

  it('has nothing in force before the first rules start', () => {
    expect(currentRules([waiting], '2026-12-31')).toMatchObject({ inForce: null, next: null });
  });
});

describe('who may do what', () => {
  it('keeps the two families apart', () => {
    const savings = holder('savings_product.view', 'savings_product.propose');
    expect(viewsProducts(savings, 'savings')).toBe(true);
    expect(viewsProducts(savings, 'bosa')).toBe(false);
    expect(proposesProducts(savings, 'bosa')).toBe(false);
  });

  const pending = { status: 'PENDING', proposedBy: 'maker' } as const;
  const both = holder(
    'savings_product.view',
    'savings_product.propose',
    'savings_product.approve',
    'gl_account.view',
    'account_mapping.view',
  );
  it('lets another person decide and the proposer withdraw', () => {
    expect(rulesActs(pending, 'checker', both, 'savings', 'on').acts).toEqual([
      'approve',
      'reject',
    ]);
    expect(rulesActs(pending, 'maker', both, 'savings', 'on').acts).toEqual(['withdraw']);
    expect(rulesActs(pending, 'checker', both, 'bosa', 'on').acts).toEqual([]);
    expect(
      rulesActs({ ...pending, status: 'APPROVED' }, 'checker', both, 'savings', 'on').acts,
    ).toEqual([]);
  });

  it('never offers an approval while the approved rules are unread', () => {
    const open = withoutComparison({ acts: ['approve', 'reject'] });
    expect(open.acts).toEqual(['reject']);
    expect(open.note).toMatch(/can't be approved yet/);
    expect(withoutComparison({ acts: ['withdraw'], note: 'x' })).toEqual({
      acts: ['withdraw'],
      note: 'x',
    });
  });

  it('keeps each family at its own address', () => {
    expect(rulesPath('bosa', 'p', 'v')).toBe('/deposits/products/member-deposits/p/rules/v');
  });
});
