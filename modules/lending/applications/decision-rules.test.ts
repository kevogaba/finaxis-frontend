import { describe, expect, it } from 'vitest';
import type { PermissionHolder } from '@/auth/permissions';
import type { Finding, ReviewedStage } from './application-contract';
import {
  applicationFixture,
  appraisalFixture,
  CAPTOR,
  detailFixture,
  stageFixture,
} from './application-fixtures';
import {
  againstTheLaw,
  amountNow,
  amountToCheckProblem,
  checksToSetAside,
  figureItems,
  stageToDecide,
} from './decision-rules';
import { decisionFormSchema, NEW_DECISION } from './decision-schemas';

const DECIDES = ['loan.view', 'loan.approve', 'loan.committee_approve'];
const approver: PermissionHolder = { permissions: DECIDES, tenantPermissions: DECIDES };
const ME = '64400000-0000-4000-8000-000000000012';
const OTHER = '64400000-0000-4000-8000-000000000013';
const said = (
  by: string,
  overridden: Finding['rule'][] = [],
): ReviewedStage['decisions'][number] => ({
  ...{ by, at: '2026-09-02T08:00:00Z', outcome: 'APPROVE', amount: '50000.00' },
  ...{ overridden, reason: null },
});
const asked = { status: 'IN_REVIEW', round: 1, submittedBy: CAPTOR } as const;
const finding = (change: Partial<Finding>): Finding => ({
  ...{ rule: 'NET_PAY', limit: '33', source: 'PRODUCT', passed: false, overridable: true },
  ...change,
});

describe('stageToDecide', () => {
  const approval = stageFixture({ type: 'APPROVAL' });

  it('is the open step for who holds its permission and took no part', () => {
    expect(stageToDecide(detailFixture(asked, approval), ME, approver)).toBe(approval);
    expect(stageToDecide(detailFixture(asked, stageFixture()), ME, approver)).toBeUndefined();
    expect(stageToDecide(detailFixture(asked, approval), undefined, approver)).toBeUndefined();
  });

  it('is never there for who wrote it down, sent it or decided already in this round', () => {
    expect(stageToDecide(detailFixture(asked, approval), CAPTOR, approver)).toBeUndefined();
    const sent = { ...asked, capturedBy: OTHER, submittedBy: ME };
    expect(stageToDecide(detailFixture(sent, approval), ME, approver)).toBeUndefined();
    const before = (round: number) =>
      stageFixture({ round, sequence: 1, status: 'PASSED', decisions: [said(ME)] });
    const now = { ...asked, round: 2 };
    const open = stageFixture({ type: 'APPROVAL', round: 2, sequence: 2 });
    expect(stageToDecide(detailFixture(now, before(2), open), ME, approver)).toBeUndefined();
    expect(stageToDecide(detailFixture(now, before(1), open), ME, approver)).toBe(open);
  });

  it('is there only while the application is in review', () => {
    const offered = detailFixture({ ...asked, status: 'OFFERED' }, approval);
    expect(stageToDecide(offered, ME, approver)).toBeUndefined();
  });
});

describe('the amount', () => {
  it('is what was asked for until somebody agreed to less', () => {
    expect(amountNow(applicationFixture())).toBe('50000.00');
    expect(amountNow(applicationFixture({ approvedAmount: '30000.00' }))).toBe('30000.00');
  });

  it('may be looked at lower, never higher', () => {
    expect(amountToCheckProblem('50000', '50000.00')).toBeNull();
    expect(amountToCheckProblem('49999.5', '50000.00')).toBeNull();
    expect(amountToCheckProblem('50000.01', '50000.00')).toMatch(/more than was asked for/);
    for (const wrong of ['', '0', '-5', '1e3', '5,000']) {
      expect(amountToCheckProblem(wrong, '50000.00')).toMatch(/Enter an amount/);
    }
  });
});

describe('the checks', () => {
  const findings = [
    finding({}),
    finding({ rule: 'TENURE' }),
    finding({ rule: 'SHARES', passed: true }),
    finding({ rule: 'SINGLE_BORROWER', source: 'LAW', overridable: false }),
  ];
  const appraisal = { ...appraisalFixture(), findings };

  it('that fail may be set aside once, and never the law’s', () => {
    const detail = detailFixture(
      asked,
      stageFixture({ type: 'COMMITTEE', quorum: 3, decisions: [said(OTHER, ['TENURE'])] }),
    );
    expect(checksToSetAside(detail, appraisal)).toEqual(['NET_PAY']);
    expect(againstTheLaw(appraisal)).toBe(true);
    expect(againstTheLaw({ ...appraisal, findings: findings.slice(0, 3) })).toBe(false);
  });

  it('come with what is left to live on', () => {
    const items = new Map(
      figureItems(appraisal).map(({ label, value }) => [label, value.replace(/\u00a0/g, ' ')]),
    );
    expect(items.get('Left to live on')).toBe('KES 59,669.00');
    const unstated = { ...appraisal, figures: { ...appraisal.figures, income: null } };
    expect(figureItems(unstated).map(({ label }) => label)).not.toContain('Left to live on');
  });
});

describe('decisionFormSchema', () => {
  const problems = (values: object, lowered = false) => {
    const read = decisionFormSchema(lowered).safeParse({
      ...NEW_DECISION,
      noInterest: true,
      ...values,
    });
    return read.success ? [] : read.error.issues.map(({ path }) => path[0]);
  };

  it('asks why for everything but a plain yes', () => {
    expect(problems({ outcome: 'yes' })).toEqual([]);
    expect(problems({ outcome: 'yes' }, true)).toEqual(['note']);
    expect(problems({ outcome: 'yes', setAside: ['NET_PAY'] })).toEqual(['note']);
    expect(problems({ outcome: 'return', note: '  ' })).toEqual(['note']);
    expect(problems({ outcome: 'refuse' })).toEqual(['refusalCode', 'note']);
  });

  it('needs a choice and no interest in the loan', () => {
    expect(problems({ noInterest: false })).toEqual(['outcome', 'noInterest']);
  });
});
