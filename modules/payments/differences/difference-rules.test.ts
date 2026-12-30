import { describe, expect, it } from 'vitest';
import type { DifferenceDetails, Problem, RecordKind } from './difference-contract';
import { settleSchema, type SettleValues } from './difference-form';
import { differencesApi, parseDifferenceQuery } from './difference-query';
import {
  answerLabel,
  answersFor,
  daysLate,
  lateness,
  settlesDifferences,
} from './difference-rules';

const holder = (...codes: string[]) => ({ permissions: codes, tenantPermissions: codes });
const EVERYTHING = holder('receipt.view', 'payout.view', 'journal.view');
const ID = '5f000000-0000-4000-8000-000000000001';

const details = (
  problem: Problem,
  direction: 'IN' | 'OUT' | null,
  kind: RecordKind | null = null,
): DifferenceDetails => ({
  difference: {
    ...{ id: ID, problem, accountId: ID, lineId: null, statementId: null, open: true },
    ...{ record: kind && { kind, id: ID }, foundOn: '07-09-2026', settleBy: null },
    ...{ escalatedOn: null, resolution: null, settledBy: null, settledAt: null },
    ...{ journalId: null, note: null, involved: false },
  },
  line: direction && {
    ...{ statementId: ID, bookedOn: '04-09-2026', direction, amount: '100' },
    ...{ reference: null, details: null, counterparty: null },
  },
});

describe('who settles differences', () => {
  it('needs the statements too', () => {
    expect(settlesDifferences(holder('reconciliation_exception.resolve'))).toBe(false);
    expect(settlesDifferences(holder('reconciliation_exception.resolve', 'statement.view'))).toBe(
      true,
    );
  });
});

describe('the answers to a difference', () => {
  it('are those the platform takes for it', () => {
    const [out, into] = [details('UNEXPLAINED_OUT', 'OUT'), details('UNEXPLAINED_IN', 'IN')];
    const usual = ['RECEIPT', 'PAYOUT', 'JOURNAL', 'CORRECTED', 'ACCEPTED'];
    expect(answersFor(out, EVERYTHING, false)).toEqual(usual);
    expect(answersFor(out, EVERYTHING, true)).toContain('FILE');
    expect(answersFor(into, EVERYTHING, true)).toEqual(usual);
    expect(answersFor(details('NOT_ON_STATEMENT', null, 'PAYOUT'), EVERYTHING, false)).toEqual([
      'UNDONE',
      'ACCEPTED',
    ]);
    expect(answersFor(details('BALANCE_DIFFERS', null), EVERYTHING, false)).toEqual(['ACCEPTED']);
    expect(answersFor(details('TRANSFER_OVERDUE', null, 'TRANSFER'), EVERYTHING, false)).toEqual(
      [],
    );
  });

  it('take an undone record of another amount only when it was a receipt', () => {
    expect(answersFor(details('AMOUNT_DIFFERS', 'IN', 'RECEIPT'), EVERYTHING, false)).toContain(
      'UNDONE',
    );
    expect(answersFor(details('AMOUNT_DIFFERS', 'OUT', 'PAYOUT'), EVERYTHING, false)).not.toContain(
      'UNDONE',
    );
  });

  it('leave out what the reader can’t look up', () => {
    expect(answersFor(details('UNEXPLAINED_OUT', 'OUT'), holder(), true)).toEqual([
      'CORRECTED',
      'ACCEPTED',
    ]);
  });

  it('say which way the money went', () => {
    expect(answerLabel('PAYOUT', 'IN')).toBe('A payout that came back');
    expect(answerLabel('PAYOUT', 'OUT')).toBe('A payout we made');
    expect(answerLabel('RECEIPT', 'OUT')).toBe('A receipt whose money was sent back');
  });
});

describe('how late a difference is', () => {
  it('counts the days since its last one, while it is open', () => {
    const until = (settleBy: string | null, open = true) =>
      daysLate({ open, settleBy }, '2026-09-07');
    expect(until('05-09-2026')).toBe(2);
    expect(until('07-09-2026')).toBe(0);
    expect(until(null)).toBe(0);
    expect(until('05-09-2026', false)).toBe(0);
    // Nothing is late while today isn't known.
    const waiting = { open: true, settleBy: '05-09-2026' };
    expect(daysLate(waiting, '9999-12-31')).toBe(0);
    expect([lateness(1), lateness(2)]).toEqual(['1 day late', '2 days late']);
  });
});

describe('the list', () => {
  it('shows what is still to settle, and drops what the platform doesn’t take', () => {
    const query = parseDifferenceQuery(
      new URLSearchParams('status=ANY&reason=OTHER&settlement_account_id=x'),
    );
    expect(query).toEqual({ status: 'OPEN', page: 0, size: 20 });
    expect(differencesApi({ ...query, problem: 'AMOUNT_DIFFERS', accountId: ID })).toBe(
      `/api/v1/reconciliation-exceptions?settlement_account_id=${ID}&reason=AMOUNT_DIFFERS&status=OPEN&page=0&size=20`,
    );
  });
});

describe('the form', () => {
  const missing = (over: Partial<SettleValues>) => {
    const values = {
      ...{ answer: 'ACCEPTED', receiptNumber: '', payoutNumber: '', fileId: '' },
      ...{ journalNumber: '', note: 'Seen.', ...over },
    };
    const result = settleSchema.safeParse(values);
    return result.success ? [] : result.error.issues.map(({ path }) => path.join('.'));
  };

  it('asks for the note, and for what the answer needs', () => {
    expect(missing({})).toEqual([]);
    expect(missing({ note: ' ' })).toEqual(['note']);
    expect(missing({ answer: '' })).toEqual(['answer']);
    expect(missing({ answer: 'RECEIPT' })).toEqual(['receiptNumber']);
    expect(missing({ answer: 'PAYOUT' })).toEqual(['payoutNumber']);
    expect(missing({ answer: 'FILE', fileId: 'x' })).toEqual(['fileId']);
    expect(missing({ answer: 'JOURNAL', journalNumber: 'J-1' })).toEqual(['journalNumber']);
    expect(missing({ answer: 'JOURNAL', journalNumber: '1005' })).toEqual([]);
  });
});
