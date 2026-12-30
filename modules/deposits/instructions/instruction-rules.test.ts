import { describe, expect, it } from 'vitest';
import { withViews } from '@/auth/permission-views';
import { accountFixture } from '../accounts/deposit-account-fixtures';
import { instructionRunSchema, instructionSchema } from './instruction-contract';
import {
  actsOn,
  hasInstructions,
  instructionItems,
  instructionTargets,
  lastTime,
  runNote,
  whatMoves,
} from './instruction-rules';

const TARGET = '60100000-0000-4000-8000-000000000001';
const wire = {
  id: '60900000-0000-4000-8000-000000000001',
  savings_account_id: '60100000-0000-4000-8000-000000000002',
  kind: 'FIXED_AMOUNT',
  amount: '5000.00',
  target: { type: 'DEPOSIT_ACCOUNT', account_id: TARGET, obligation: null, signed_by: [] },
  frequency: 'MONTHLY',
  given_on: '01-07-2026',
  starts_on: '05-07-2026',
  ends_on: null,
  next_run_on: '05-10-2026',
  retries: 3,
  status: 'ACTIVE',
  row_version: 0,
};
const instruction = instructionSchema.parse(wire);
const run = (more: object = {}) =>
  instructionRunSchema.parse({
    ...{ id: '60900000-0000-4000-8000-000000000011', due_on: '05-09-2026', status: 'FAILED' },
    ...{ attempts: 4, attempted_on: '08-09-2026', failure_code: 'deposits.balance_insufficient' },
    ...more,
  });
const names = new Map([[TARGET, 'Member deposits, D-1']]);
const holding = (...codes: string[]) => {
  const held = withViews(codes);
  return { permissions: held, tenantPermissions: held };
};

describe('standing instructions', () => {
  it('say what moves and where', () => {
    const text = (more: object) =>
      whatMoves({ ...instruction, ...more }, 'KES', names).replace(/\s/g, ' ');
    expect(text({})).toBe('KES 5,000.00 to Member deposits, D-1');
    expect(text({ toAccountId: 'elsewhere' })).toBe('KES 5,000.00 to another account of theirs');
    expect(text({ kind: 'SWEEP_ABOVE', target: 'PAYOUT' })).toBe(
      'Everything above KES 5,000.00 to the member',
    );
    expect(text({ target: 'OBLIGATION', owed: null })).toBe('KES 5,000.00 to what they owe');
    expect(text({ target: 'OBLIGATION', owed: 'SHARES' })).toBe(
      'KES 5,000.00 to what they owe: shares',
    );
  });

  it('say how the last time went', () => {
    expect(lastTime(null)).toBe('Never');
    expect(lastTime(run())).toMatch(/^Not done, 5 Sept? 2026$/);
    expect(runNote(run())).toBe('There wasn’t enough money in the account. Tried 4 times.');
    expect(runNote(run({ attempts: 1, failure_code: 'deposits.account_not_open' }))).toMatch(
      /^The account isn’t open/,
    );
    expect(runNote(run({ status: 'DONE', failure_code: null }))).toBeNull();
    expect(runNote(run({ status: 'NOTHING_DUE', failure_code: null }))).toBeNull();
  });

  it('show the next day only while they run', () => {
    const labels = (more: object) =>
      instructionItems({ ...instruction, ...more }, 'KES', names).map(({ label }) => label);
    expect(labels({})).toContain('Next time');
    expect(labels({ status: 'PAUSED', nextOn: null })).not.toContain('Next time');
  });

  it('are paused or started again, and ended once', () => {
    expect(actsOn('ACTIVE')).toEqual(['pause', 'end']);
    expect(actsOn('PAUSED')).toEqual(['resume', 'end']);
    expect(actsOn('ENDED')).toEqual([]);
  });

  it('are for savings that aren’t fixed or call deposits', () => {
    expect(hasInstructions(accountFixture())).toBe(true);
    expect(hasInstructions(accountFixture({ productType: 'FIXED' }))).toBe(false);
    expect(hasInstructions(accountFixture({ savings: null }))).toBe(false);
  });

  it('go only where the person may send the money', () => {
    const account = accountFixture();
    const targets = (...codes: string[]) => instructionTargets(holding(...codes), account);
    expect(targets('savings.maintain')).toEqual([]);
    expect(targets('savings.transfer')).toEqual([]);
    expect(targets('savings.maintain', 'savings.transfer')).toEqual([
      'DEPOSIT_ACCOUNT',
      'OBLIGATION',
    ]);
    expect(targets('savings.maintain', 'savings.withdraw')).toEqual(['PAYOUT']);
    expect(
      instructionTargets(holding('savings.maintain', 'savings.transfer'), {
        ...account,
        status: 'CLOSED',
      }),
    ).toEqual([]);
  });
});
