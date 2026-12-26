import { describe, expect, it } from 'vitest';
import { withViews } from '@/auth/permission-views';
import {
  APPROVAL_KINDS,
  approvableKinds,
  approvalBranchHint,
  describeApproval,
  type ApprovalKindId,
} from './approvals-rules';
import { parseApprovalsQuery } from './approvals-query';

const wide = (codes: readonly string[]) => ({
  permissions: [...codes],
  tenantPermissions: codes,
});
const KINDS = Object.keys(APPROVAL_KINDS) as ApprovalKindId[];
const RECORD = '11111111-1111-4111-8111-111111111111';
const PARENT = '22222222-2222-4222-8222-222222222222';
const HEAD_OFFICE = 'b-head';
const NORTH = 'b-north';

describe('approvableKinds', () => {
  it.each(KINDS)('needs the approve code of %s with its views', (id) => {
    const codes = withViews([APPROVAL_KINDS[id].code]);
    expect(approvableKinds(wide(codes))).toEqual([id]);
    expect(approvableKinds(wide([APPROVAL_KINDS[id].code]))).toEqual([]);
  });
});

describe('describeApproval', () => {
  it.each([
    ['MANUAL_JOURNAL', `/accounting/manual-journals/${RECORD}`],
    ['GL_ACCOUNT', `/accounting/accounts/${RECORD}`],
    ['FISCAL_PERIOD_CLOSE', `/accounting/fiscal/periods/${PARENT}`],
    ['OPENING_BALANCE', `/accounting/opening-balances/${RECORD}`],
    ['SURPLUS_APPROPRIATION', `/accounting/appropriations/${RECORD}`],
    ['POSTING_RULE_VERSION', `/accounting/posting-rules/${PARENT}/versions/${RECORD}`],
    ['ACCOUNT_MAPPING_SET', `/accounting/mapping-sets/${RECORD}`],
    ['CHART_TEMPLATE_ADOPTION', `/accounting/accounts/templates/requests/${RECORD}`],
    ['EXCHANGE_RATE', `/accounting/exchange-rates/${RECORD}`],
    ['EXCHANGE_RATE_TOLERANCE', `/accounting/exchange-rates/tolerances/${RECORD}`],
    ['BALANCE_WATCH_THRESHOLD', `/accounting/accounts/balance-watch/${RECORD}`],
  ])('opens the record of %s', (type, href) => {
    expect(describeApproval({ type, recordId: RECORD, parentId: PARENT }).href).toBe(href);
  });

  it('opens the list when the platform does not say which period or rule holds it', () => {
    const at = (type: string) => describeApproval({ type, recordId: RECORD, parentId: null }).href;
    expect(at('FISCAL_PERIOD_CLOSE')).toBe('/accounting/fiscal');
    expect(at('POSTING_RULE_VERSION')).toBe('/accounting/posting-rules');
  });

  it('shows a kind it does not know, with no link', () => {
    expect(describeApproval({ type: 'NEW_KIND', recordId: RECORD, parentId: null })).toEqual({
      kind: 'Other',
      href: null,
    });
  });
});

describe('parseApprovalsQuery', () => {
  it('keeps a kind the reader may approve and drops any other', () => {
    const read = (query: string) =>
      parseApprovalsQuery(new URLSearchParams(query), ['GL_ACCOUNT', 'MANUAL_JOURNAL']);
    expect(read('type=GL_ACCOUNT&page=1&size=50')).toEqual({
      kind: 'GL_ACCOUNT',
      page: 1,
      size: 50,
    });
    expect(read('type=EXCHANGE_RATE').kind).toBeNull();
    expect(read('type=nonsense').kind).toBeNull();
  });
});

describe('approvalBranchHint', () => {
  it('names the branch to select when the journal belongs to another branch', () => {
    expect(approvalBranchHint(HEAD_OFFICE, null, 'Head Office')).toBe(
      'Select Head Office to approve.',
    );
    expect(approvalBranchHint(HEAD_OFFICE, NORTH, 'Head Office')).toBe(
      'Select Head Office to approve.',
    );
  });

  it("gives no hint for the selected branch's journals or those with no branch", () => {
    expect(approvalBranchHint(HEAD_OFFICE, HEAD_OFFICE, 'Head Office')).toBeUndefined();
    expect(approvalBranchHint(null, NORTH, 'Head Office')).toBeUndefined();
  });
});
