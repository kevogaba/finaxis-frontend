import { describe, expect, it } from 'vitest';
import { policyFixture, stageFixture, stagesFixture } from './policy-fixtures';
import {
  bandLabel,
  decidersSummary,
  flagsLabel,
  inOrder,
  peopleLabel,
  policyActs,
  stagesProblem,
  triedLoanOf,
} from './policy-rules';

const board = (over = {}) => stageFixture({ sequence: 9, type: 'BOARD', ...over });

describe('the words of a stage', () => {
  it('say which amounts, which loans and how many people', () => {
    expect(bandLabel({ above: '0.00', upTo: null }, 'KES')).toBe('Every amount');
    expect(bandLabel({ above: '0.00', upTo: '100000' }, 'KES')).toMatch(/^Up to .*100,000/);
    expect(bandLabel({ above: '100000', upTo: null }, 'KES')).toMatch(/^Above .*100,000/);
    expect(bandLabel({ above: '100', upTo: '200' }, 'KES')).toMatch(/^Above .*100.*, up to .*200/);
    expect(flagsLabel([])).toBe('All loans');
    expect(flagsLabel(['INSIDER', 'TOP_UP'])).toBe(
      'Only loans to insiders, or top-ups of a running loan',
    );
    expect(peopleLabel({ quorum: 1, scope: 'BRANCH' })).toBe("1 person at the member's branch");
    expect(peopleLabel({ quorum: 3, scope: 'TENANT' })).toBe('3 people');
  });

  it('put the stages in order, and name those who decide', () => {
    const [first, second, third] = stagesFixture();
    expect(
      inOrder([third, second, first].filter((stage) => stage !== undefined)).map(
        ({ index }) => index,
      ),
    ).toEqual([2, 1, 0]);
    expect(decidersSummary(policyFixture())).toEqual([
      expect.stringMatching(/^Approval within a limit: up to /),
      expect.stringMatching(/^Credit committee: above /),
      'Board: only loans to insiders',
    ]);
  });

  it('keep a currency in capitals in the summary', () => {
    expect(decidersSummary(policyFixture()).join(' ')).not.toMatch(/kes|ksh/);
  });
});

describe('what a whole set of stages must be', () => {
  it('takes rules in which every amount is decided and the board sees insiders', () => {
    expect(stagesProblem(stagesFixture())).toBeNull();
    expect(stagesProblem([board()])).toBeNull();
  });

  it('needs somebody who decides on every amount, whoever borrows', () => {
    expect(stagesProblem([])).toMatch(/at least one/);
    const insiders = board({ flags: ['INSIDER'] });
    expect(stagesProblem([insiders])).toMatch(/nobody who decides/);
    expect(stagesProblem([stageFixture({ type: 'RECOMMENDATION' }), insiders])).toMatch(/nobody/);
    expect(stagesProblem([stageFixture({ upTo: '100' }), insiders])).toMatch(/nobody/);
    expect(stagesProblem([stageFixture({ above: '100' }), insiders])).toMatch(/nobody/);
    expect(
      stagesProblem([
        stageFixture({ upTo: '100' }),
        stageFixture({ sequence: 2, above: '200' }),
        insiders,
      ]),
    ).toMatch(/nobody/);
  });

  it('needs the board for every loan to an insider', () => {
    expect(stagesProblem([stageFixture()])).toMatch(/board/);
    expect(stagesProblem([stageFixture(), board({ flags: ['INSIDER'], above: '100' })])).toMatch(
      /board/,
    );
    expect(stagesProblem([stageFixture(), board({ flags: ['TOP_UP'] })])).toMatch(/board/);
  });

  it('needs the stages of one number to follow on from each other', () => {
    const pair = (upTo: string | null, above: string) => [
      stageFixture({ above }),
      stageFixture({ upTo }),
      board({ flags: ['INSIDER'] }),
    ];
    expect(stagesProblem(pair('100', '100.00'))).toBeNull();
    for (const [upTo, above] of [
      ['100', '200'],
      ['200', '100'],
      [null, '100'],
    ] as const) {
      expect(stagesProblem(pair(upTo, above))).toMatch(/numbered 1 don't follow on/);
    }
  });
});

describe('a loan to try', () => {
  const tried = (query: string) => triedLoanOf(new URLSearchParams(query), 'KES');
  it('is read from the address, when it is one', () => {
    expect(tried('amount=5000&kind=INSIDER')).toEqual({ amount: '5000', kinds: ['INSIDER'] });
    expect(tried('amount=5000&kind=TOP_UP,INSIDER')?.kinds).toEqual(['INSIDER', 'TOP_UP']);
    expect(tried('amount=5000&kind=FRIEND')).toEqual({ amount: '5000', kinds: [] });
    for (const query of ['', 'amount=0', 'amount=-5', 'amount=5.001', 'amount=lots']) {
      expect(tried(query)).toBeNull();
    }
  });
});

describe('who decides on a version', () => {
  const all = ['loan_policy.view', 'loan_policy.propose', 'loan_policy.approve'];
  const holder = { permissions: all, tenantPermissions: all };
  const pending = policyFixture({ status: 'PENDING' });

  it('is another person, unless the institution switched that off', () => {
    expect(policyActs(pending, 'other', holder, 'on').acts).toEqual(['approve', 'reject']);
    expect(policyActs(pending, 'maker', holder, 'on').acts).toEqual(['withdraw']);
    expect(policyActs(pending, 'maker', holder, 'off').acts).toEqual(['approve', 'withdraw']);
    expect(policyActs(policyFixture(), 'other', holder, 'on').acts).toEqual([]);
  });
});
