import { describe, expect, it } from 'vitest';

import {
  journalLineageSchema,
  journalReversalSchema,
  postedJournalPageSchema,
  postedJournalSchema,
} from './posted-contract';

const ID = '0f000000-0000-4000-8000-000000000001';
const LINE_ID = '0f000000-0000-4000-8000-000000000002';
const ACCOUNT = '0a000000-0000-4000-8000-000000000003';
const PERIOD = '0c000000-0000-4000-8000-000000000004';
const BRANCH = '0b100000-0000-4000-8000-00000000000a';
const RULE = '0d000000-0000-4000-8000-000000000005';

function line(overrides: Record<string, unknown> = {}) {
  return {
    line_number: 1,
    account_id: ACCOUNT,
    account_code: '1000',
    account_name: 'Cash',
    side: 'DEBIT',
    amount: '1000.000000',
    currency_code: 'KES',
    functional_amount: '1000.000000',
    functional_currency_code: 'KES',
    functional_per_unit_rate: '1.0000000000',
    narrative: null,
    subledger_reference: null,
    source_module: 'accounting',
    ...overrides,
  };
}

function journal(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    entry_number: '1001',
    entry_type: 'MANUAL',
    branch_id: BRANCH,
    fiscal_period_id: PERIOD,
    posting_date: '07-09-2026',
    business_date: '07-09-2026',
    currency_code: 'KES',
    functional_currency_code: 'KES',
    total_functional_amount: '1000.000000',
    line_count: 2,
    narrative: 'Rent',
    reverses_journal_entry_id: null,
    posted_at: '2026-09-07T08:30:00Z',
    posted_by: null,
    prepared_by: null,
    submitted_by: null,
    reversed_by_journal_entry_id: null,
    posting_journals: null,
    reversed_only_by: null,
    lines: [line(), line({ line_number: 2, side: 'CREDIT', account_id: LINE_ID })],
    ...overrides,
  };
}

describe('posted journal contract (E.3)', () => {
  it('parses a MANUAL journal with two KES lines at storage scale and trims to 2 places', () => {
    const parsed = postedJournalSchema.parse(journal());
    expect(parsed.totalFunctionalAmount).toBe('1000.00');
    expect(parsed.lines.map((entry) => entry.amount)).toEqual(['1000.00', '1000.00']);
    expect(parsed.lines[0]?.functionalAmount).toBe('1000.00');
    expect(parsed.lines[0]?.functionalPerUnitRate).toBe('1');
    expect(parsed.entryNumber).toBe('1001');
    expect(parsed.reversedByJournalEntryId).toBeNull();
    expect(parsed.reversesJournalEntryId).toBeNull();
    expect(parsed.postingDate).toBe('07-09-2026');
    expect(parsed.lineCount).toBe(2);
  });

  it('trims the zeros of a USD line rate (129.5000000000 is 129.5) and its functional amount by KES', () => {
    const parsed = postedJournalSchema.parse(
      journal({
        currency_code: 'USD',
        lines: [
          line({
            currency_code: 'USD',
            amount: '1000.000000',
            functional_amount: '129500.000000',
            functional_per_unit_rate: '129.5000000000',
          }),
        ],
      }),
    );
    const [usd] = parsed.lines;
    expect(usd?.currencyCode).toBe('USD');
    expect(usd?.functionalPerUnitRate).toBe('129.5');
    expect(usd?.functionalAmount).toBe('129500.00');
  });

  it('keeps 98765432109876543.210000 as 98765432109876543.21', () => {
    const parsed = postedJournalSchema.parse(
      journal({
        total_functional_amount: '98765432109876543.210000',
        lines: [
          line({
            amount: '98765432109876543.210000',
            functional_amount: '98765432109876543.210000',
          }),
        ],
      }),
    );
    expect(parsed.totalFunctionalAmount).toBe('98765432109876543.21');
    expect(parsed.lines[0]?.amount).toBe('98765432109876543.21');
    expect(parsed.lines[0]?.functionalAmount).toBe('98765432109876543.21');
  });

  it('rejects an ISO posting_date', () => {
    expect(() => postedJournalSchema.parse(journal({ posting_date: '2026-09-07' }))).toThrow();
  });

  it('tolerates an unknown entry_type', () => {
    const parsed = postedJournalSchema.parse(journal({ entry_type: 'SOMETHING_NEW' }));
    expect(parsed.entryType).toBe('SOMETHING_NEW');
  });

  it('parses a page with next_cursor 2026-09-07.<uuid>', () => {
    const summary = journal();
    delete (summary as Record<string, unknown>).lines;
    delete (summary as Record<string, unknown>).reversed_by_journal_entry_id;
    const page = postedJournalPageSchema.parse({
      items: [summary],
      next_cursor: `2026-09-07.${ID}`,
      page_size: 20,
    });
    expect(page.nextCursor).toBe(`2026-09-07.${ID}`);
    expect(page.pageSize).toBe(20);
    expect(page.items[0]?.totalFunctionalAmount).toBe('1000.00');
  });

  it('parses a lineage whose journal is null', () => {
    const parsed = journalLineageSchema.parse({
      posting_request: {
        id: LINE_ID,
        source_module: 'accounting',
        source_entity_type: 'FX_REVALUATION',
        source_entity_id: ID,
        source_reference: 'fx-run:1',
        event_code: 'FX_REVALUATION',
        status: 'PENDING',
        posting_rule_version_id: RULE,
        corrects_posting_request_id: null,
        posting_date: '07-09-2026',
        business_date: '07-09-2026',
        posted_at: null,
        posted_by: null,
        prepared_by: null,
        submitted_by: null,
      },
      journal: null,
      reversed_by_journal_entry_id: null,
      corrected_by_posting_request_id: null,
    });
    expect(parsed.journal).toBeNull();
    expect(parsed.postingRequest.status).toBe('PENDING');
    expect(parsed.postingRequest.postingRuleVersionId).toBe(RULE);
    expect(parsed.postingRequest.postedAt).toBeNull();
    expect(parsed.correctedByPostingRequestId).toBeNull();
  });

  it('parses a reversal response with replayed true', () => {
    const parsed = journalReversalSchema.parse({
      reversal: journal({ entry_type: 'REVERSAL', reverses_journal_entry_id: ID }),
      reversed_journal_entry_id: ID,
      replayed: true,
    });
    expect(parsed.replayed).toBe(true);
    expect(parsed.reversedJournalEntryId).toBe(ID);
    expect(parsed.reversal.reversesJournalEntryId).toBe(ID);
  });

  it('accepts posted_at with +03:00', () => {
    const parsed = postedJournalSchema.parse(journal({ posted_at: '2026-09-07T11:30:00+03:00' }));
    expect(parsed.postedAt).toBe('2026-09-07T11:30:00+03:00');
  });
});
