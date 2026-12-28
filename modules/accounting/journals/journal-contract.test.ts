import { describe, expect, it } from 'vitest';
import {
  manualJournalApprovalSchema,
  manualJournalPageSchema,
  manualJournalRevisionPageSchema,
  manualJournalSchema,
} from './journal-contract';

const ID = '0f000000-0000-4000-8000-000000000001';
const ACCOUNT = '0a000000-0000-4000-8000-000000000001';
const USER = '0e000000-0000-4000-8000-000000000001';

const line = (overrides: Record<string, unknown> = {}) => ({
  line_number: 1,
  account_id: ACCOUNT,
  account_code: '1000',
  account_name: 'Cash',
  side: 'DEBIT',
  amount: '100.00',
  currency_code: 'KES',
  narrative: null,
  functional_per_unit_rate: '1',
  functional_amount: '100.00',
  settles_at_carrying: false,
  ...overrides,
});

const journal = (overrides: Record<string, unknown> = {}) => ({
  id: ID,
  status: 'DRAFT',
  title: 'Accrual',
  narrative: 'Month end accrual',
  external_reference: null,
  branch_id: null,
  transaction_date: '07-09-2026',
  value_date: '07-09-2026',
  posting_date: null,
  status_reason: null,
  journal_entry_id: null,
  row_version: 3,
  created_by: null,
  submitted_by: null,
  approved_by: null,
  functional_currency_code: 'KES',
  lines: [line(), line({ line_number: 2, side: 'CREDIT' })],
  ...overrides,
});

describe('manual journal contract (D.4)', () => {
  it('trims storage-scale zeros past the minor unit, never a real digit', () => {
    const parsed = manualJournalSchema.parse(
      journal({
        lines: [
          line({ amount: '1000.000000', functional_amount: '1000.000000' }),
          line({ line_number: 2, amount: '1.125000', functional_amount: '1.125000' }),
        ],
      }),
    );
    expect(parsed.lines[0]).toMatchObject({ amount: '1000.00', functionalAmount: '1000.00' });
    expect(parsed.lines[1]).toMatchObject({ amount: '1.125', functionalAmount: '1.125' });
  });

  it('keeps the settlement flag, and refuses a line without it rather than reading it as off', () => {
    const parsed = manualJournalSchema.parse(
      journal({ lines: [line({ settles_at_carrying: true }), line({ line_number: 2 })] }),
    );
    expect(parsed.lines.map((entry) => entry.settlesAtCarrying)).toEqual([true, false]);
    expect(
      manualJournalSchema.safeParse(journal({ lines: [line({ settles_at_carrying: undefined })] }))
        .success,
    ).toBe(false);
  });

  it('trims the zeros of a storage-scale rate (1.0000000000 is 1)', () => {
    const parsed = manualJournalSchema.parse(
      journal({
        lines: [
          line({ functional_per_unit_rate: '1.0000000000' }),
          line({ line_number: 2, functional_per_unit_rate: '129.5000000000' }),
        ],
      }),
    );
    expect(parsed.lines.map((l) => l.functionalPerUnitRate)).toEqual(['1', '129.5']);
  });

  it('parses a draft with a foreign line whose rate and functional amount are null', () => {
    const parsed = manualJournalSchema.parse(
      journal({
        lines: [
          line({ currency_code: 'USD', functional_per_unit_rate: null, functional_amount: null }),
          line({ line_number: 2, side: 'CREDIT' }),
        ],
      }),
    );
    expect(parsed.lines[0]).toMatchObject({
      currencyCode: 'USD',
      functionalPerUnitRate: null,
      functionalAmount: null,
    });
    expect(parsed.rowVersion).toBe(3);
  });

  it('maps the snake_case journal to camelCase fields, nullable dates stay null', () => {
    const parsed = manualJournalSchema.parse(journal());
    expect(parsed).toMatchObject({
      id: ID,
      status: 'DRAFT',
      externalReference: null,
      branchId: null,
      transactionDate: '07-09-2026',
      postingDate: null,
      journalEntryId: null,
      statusReason: null,
    });
    expect(parsed.lines[1]).toMatchObject({
      lineNumber: 2,
      accountId: ACCOUNT,
      side: 'CREDIT',
      functionalPerUnitRate: '1',
    });
  });

  it('parses a posted journal with journal_entry_id', () => {
    const entry = '0b000000-0000-4000-8000-000000000001';
    const parsed = manualJournalSchema.parse(
      journal({ status: 'POSTED', journal_entry_id: entry }),
    );
    expect(parsed.status).toBe('POSTED');
    expect(parsed.journalEntryId).toBe(entry);
  });

  it('keeps dd-MM-yyyy dates and rejects 2026-09-07', () => {
    expect(manualJournalSchema.parse(journal({ posting_date: '31-08-2026' })).postingDate).toBe(
      '31-08-2026',
    );
    expect(() => manualJournalSchema.parse(journal({ transaction_date: '2026-09-07' }))).toThrow();
  });

  it('keeps the value of 98765432109876543.210000, dropping only the zeros past the minor unit', () => {
    const parsed = manualJournalSchema.parse(
      journal({ lines: [line({ amount: '98765432109876543.210000' }), line({ line_number: 2 })] }),
    );
    expect(parsed.lines[0]?.amount).toBe('98765432109876543.21');
  });

  it('tolerates an unknown status and side', () => {
    const parsed = manualJournalSchema.parse(
      journal({ status: 'VOIDED', lines: [line({ side: 'MEMO' }), line({ line_number: 2 })] }),
    );
    expect(parsed.status).toBe('VOIDED');
    expect(parsed.lines[0]?.side).toBe('MEMO');
  });

  it('parses a page of summaries with next_cursor and page_size', () => {
    const parsed = manualJournalPageSchema.parse({
      items: [{ ...journal(), lines: undefined }],
      next_cursor: ID,
      page_size: 20,
    });
    expect(parsed).toMatchObject({ nextCursor: ID, pageSize: 20 });
    expect(parsed.items[0]).not.toHaveProperty('lines');
  });

  it('parses a revision page with amended_at at +03:00', () => {
    const parsed = manualJournalRevisionPageSchema.parse({
      items: [
        {
          revision_number: 1,
          replaced_row_version: 2,
          title: 'Accrual',
          narrative: 'Month end accrual',
          external_reference: 'REF-1',
          branch_id: null,
          transaction_date: '07-09-2026',
          value_date: null,
          posting_date: null,
          lines: [line(), line({ line_number: 2, side: 'CREDIT' })],
          amended_by: USER,
          amended_at: '2026-09-07T10:15:00+03:00',
        },
      ],
      page: {
        number: 0,
        size: 10,
        total_items: 1,
        total_pages: 1,
        has_next: false,
        has_previous: false,
      },
    });
    expect(parsed.items[0]).toMatchObject({
      revisionNumber: 1,
      replacedRowVersion: 2,
      externalReference: 'REF-1',
      amendedBy: USER,
      amendedAt: '2026-09-07T10:15:00+03:00',
    });
    expect(parsed.page).toMatchObject({ totalItems: 1, hasNext: false });
  });

  it('parses an approval response with entry_number as a string', () => {
    const entry = '0b000000-0000-4000-8000-000000000001';
    const parsed = manualJournalApprovalSchema.parse({
      manual_journal: journal({ status: 'POSTED', journal_entry_id: entry }),
      journal_entry_id: entry,
      entry_number: '1042',
      business_date: '07-09-2026',
      line_count: 2,
    });
    expect(parsed).toMatchObject({
      journalEntryId: entry,
      entryNumber: '1042',
      businessDate: '07-09-2026',
      lineCount: 2,
    });
    expect(parsed.manualJournal.status).toBe('POSTED');
  });
});
