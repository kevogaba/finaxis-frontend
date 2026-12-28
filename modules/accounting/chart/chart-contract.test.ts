import { describe, expect, it } from 'vitest';
import { ancestrySchema, glAccountPageSchema, glAccountSchema } from './chart-contract';

const ID = '0c000000-0000-4000-8000-000000000001';
const PARENT = '0c000000-0000-4000-8000-000000000002';

const wireAccount = {
  id: ID,
  code: '1000.01',
  name: 'Cash_on hand - branch',
  account_class: 'ASSET',
  usage: 'POSTABLE',
  status: 'ACTIVE',
  normal_balance: 'DEBIT',
  parent_account_id: PARENT,
  description: 'Teller cash',
  is_contra_account: false,
  manual_posting_allowed: true,
  is_control_account: true,
  control_subledger_kind: 'TELLER_CASH',
  currency_code: 'KES',
  designation: null,
  balance_watch: null,
  is_monetary: true,
  status_reason: 'Approved by the controller',
  row_version: 7,
  created_by: { id: '0c000000-0000-4000-8000-00000000000a', display_name: 'Amina Otieno' },
  submitted_by: null,
  approved_by: null,
};

describe('chart of accounts contract (B.3)', () => {
  it('parses every wire field into camelCase, keeping the is_ prefix on the wire only', () => {
    expect(glAccountSchema.parse(wireAccount)).toEqual({
      id: ID,
      code: '1000.01',
      name: 'Cash_on hand - branch',
      accountClass: 'ASSET',
      usage: 'POSTABLE',
      status: 'ACTIVE',
      normalBalance: 'DEBIT',
      parentAccountId: PARENT,
      description: 'Teller cash',
      isContraAccount: false,
      manualPostingAllowed: true,
      isControlAccount: true,
      controlSubledgerKind: 'TELLER_CASH',
      currencyCode: 'KES',
      designation: null,
      balanceWatch: null,
      isMonetary: true,
      statusReason: 'Approved by the controller',
      rowVersion: 7,
      createdBy: { id: '0c000000-0000-4000-8000-00000000000a', displayName: 'Amina Otieno' },
      submittedBy: null,
      approvedBy: null,
    });
  });

  it('keeps nullable fields as null and tolerates an unknown enum value', () => {
    const parsed = glAccountSchema.parse({
      ...wireAccount,
      parent_account_id: null,
      description: null,
      control_subledger_kind: null,
      status_reason: null,
      status: 'ARCHIVED_BY_FUTURE_RELEASE',
      account_class: 'REVENUE',
    });
    expect(parsed).toMatchObject({
      parentAccountId: null,
      description: null,
      controlSubledgerKind: null,
      statusReason: null,
      status: 'ARCHIVED_BY_FUTURE_RELEASE',
      accountClass: 'REVENUE',
    });
  });

  it('rejects a body without an id', () => {
    expect(glAccountSchema.safeParse({ ...wireAccount, id: undefined }).success).toBe(false);
  });

  it('parses a keyset page, mapping next_cursor and page_size', () => {
    const page = glAccountPageSchema.parse({
      items: [wireAccount],
      next_cursor: '1000.01',
      page_size: 20,
    });
    expect(page).toMatchObject({ nextCursor: '1000.01', pageSize: 20 });
    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.accountClass).toBe('ASSET');
  });

  it('parses an ancestry response as items, root first', () => {
    const parsed = ancestrySchema.parse({ items: [wireAccount] });
    expect(parsed.items[0]?.isControlAccount).toBe(true);
  });
});
