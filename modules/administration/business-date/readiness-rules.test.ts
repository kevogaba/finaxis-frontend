import { describe, expect, it } from 'vitest';
import { cobReadinessSchema } from './business-date-contract';
import {
  failingBlockingChecks,
  problemName,
  readinessGroups,
  readinessLabel,
} from './readiness-rules';

const wire = (checks: unknown[], ready = false) =>
  cobReadinessSchema.parse({ business_date: '07-09-2026', status: 'OPEN', ready, checks });

const check = (code: string, severity: string, status: string, count?: number) => ({
  code,
  severity,
  status,
  detail: 'backend prose that must never be shown',
  ...(count === undefined ? {} : { count }),
});

describe('cob readiness contract', () => {
  it('drops detail and reads an absent count as null', () => {
    const parsed = wire([check('business_date_open', 'BLOCKING', 'PASS')], true);
    expect(parsed.checks).toEqual([
      { code: 'business_date_open', severity: 'BLOCKING', status: 'PASS', count: null },
    ]);
  });

  it('rejects an unknown severity or result', () => {
    expect(
      cobReadinessSchema.safeParse({
        business_date: '07-09-2026',
        status: 'OPEN',
        ready: true,
        checks: [check('x', 'FATAL', 'PASS')],
      }).success,
    ).toBe(false);
  });
});

describe('readiness labels', () => {
  const only = (code: string, status: string, count?: number) => {
    const [first] = wire([check(code, 'BLOCKING', status, count)]).checks;
    if (!first) throw new Error('expected one check');
    return first;
  };

  it('labels a passing and a failing check by code', () => {
    expect(readinessLabel(only('business_date_open', 'PASS'))).toBe('Business date is open');
    expect(readinessLabel(only('business_date_open', 'FAIL'))).toBe("Business date isn't open");
  });

  it('counts, singular and plural', () => {
    expect(readinessLabel(only('manual_journals_pending_approval', 'FAIL', 1))).toBe(
      '1 manual journal waiting for approval',
    );
    expect(readinessLabel(only('manual_journals_draft', 'WARN', 3))).toBe(
      '3 manual journals still in draft',
    );
  });

  it('names all three causes of a closed next period, with no count', () => {
    expect(readinessLabel(only('next_business_date_period_open', 'FAIL'))).toMatch(
      /no open fiscal period.*closed/,
    );
  });

  it('labels the year-end account check without claiming one exists when it only passes', () => {
    expect(readinessLabel(only('retained_earnings_account_designated', 'PASS'))).toBe(
      'Nothing missing for the year-end close',
    );
    expect(readinessLabel(only('retained_earnings_account_designated', 'WARN'))).toBe(
      'A fiscal year is due to close, but no active account has the retained earnings designation',
    );
  });

  it('reads an unknown code generically', () => {
    expect(readinessLabel(only('some_new_check', 'FAIL'))).toBe('Check some new check');
  });
});

describe('what holds the day open', () => {
  const { checks, ...rest } = wire([
    check('organisation_active', 'BLOCKING', 'PASS'),
    check('manual_journals_draft', 'ADVISORY', 'WARN', 1),
    check('tills_closed', 'BLOCKING', 'FAIL', 2),
  ]);

  it('is the blocking checks that fail, and no advice', () => {
    expect(failingBlockingChecks({ checks, ...rest }).map(({ code }) => code)).toEqual([
      'tills_closed',
    ]);
  });

  it('comes first, then what is worth knowing, then what is done', () => {
    expect(
      readinessGroups(checks).map((group) => [group.title, group.checks.map(readinessLabel)]),
    ).toEqual([
      ['Still to do', ['2 tills still open']],
      ['Worth knowing', ['1 manual journal still in draft']],
      ['Done', ['Institution is active']],
    ]);
  });

  it('leaves out a group that has nothing', () => {
    expect(readinessGroups(checks.slice(0, 1)).map(({ title }) => title)).toEqual(['Done']);
  });

  it('is named without a number where only its code is known', () => {
    expect(problemName('tills_closed')).toBe('Tills still open');
    expect(problemName('some_new_check')).toBe('Check some new check');
  });
});
