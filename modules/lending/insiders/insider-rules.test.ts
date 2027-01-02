import { describe, expect, it } from 'vitest';
import { insiderSchema, type Insider } from './insider-contract';
import { askedBy, endActs, endLabel, insiderActs, reasonLabel } from './insider-rules';
import { insiderBody, insiderFormSchema, NEW_INSIDER } from './insider-schemas';

const id = (last: number) => `64000000-0000-4000-8000-0000000000${last}`;
const wire = {
  id: id(41),
  member_id: id(10),
  capacity: 'RELATED',
  related_to_member_id: id(11),
  relationship: 'SPOUSE',
  user_account_id: null,
  effective_from: '01-03-2024',
  decision: {
    status: 'APPROVED',
    proposed_by: id(20),
    proposed_at: '2026-07-02T09:00:00Z',
    decided_by: id(21),
    decided_at: '2026-07-03T09:00:00Z',
    decision_reason: null,
    self_approved: false,
  },
  end: {
    ends_on: '30-09-2026',
    proposed_by: id(20),
    proposed_at: '2026-07-02T09:00:00Z',
    agreed_by: null,
    agreed_at: null,
    self_approved: false,
  },
  row_version: 2,
};
const entry: Insider = insiderSchema.parse(wire);
const without: Insider = { ...entry, end: null };
const codes = ['loan_insider.view', 'loan_insider.propose', 'loan_insider.approve', 'member.view'];
const holder = { permissions: codes, tenantPermissions: codes };

describe('an entry of the register', () => {
  it('says why the person is an insider, and what is known of its end', () => {
    expect(entry).toMatchObject({ effectiveFrom: '01-03-2024', userId: null, status: 'APPROVED' });
    expect(reasonLabel(entry, 'Daudi Njoroge')).toBe('Husband or wife of Daudi Njoroge');
    expect(reasonLabel({ capacity: 'BOARD', relationship: null }, null)).toBe('Board member');
    expect(endLabel(entry.end)).toMatch(/waits for approval$/);
    expect(endLabel(entry.end && { ...entry.end, agreedBy: id(21) })).toMatch(/^Until /);
    expect(endLabel(null)).toBeNull();
  });

  it('names whoever asked for what waits', () => {
    expect(askedBy(entry)).toBe(id(20));
    expect(askedBy(without)).toBeNull();
    expect(askedBy({ ...without, status: 'PENDING', proposedBy: id(22) })).toBe(id(22));
  });
});

describe('what a person can do to an entry', () => {
  it('needs a second person for a new entry', () => {
    const pending = { status: 'PENDING', proposedBy: 'me' } as const;
    expect(insiderActs(pending, 'other', holder, 'on').acts).toEqual(['approve', 'reject']);
    expect(insiderActs(pending, 'me', holder, 'on').acts).toEqual(['withdraw']);
    expect(insiderActs(entry, 'other', holder, 'on').acts).toEqual([]);
  });

  it('needs a second person for its end, which whoever keeps the register may drop', () => {
    expect(endActs(without, 'me', holder, 'on').acts).toEqual(['set']);
    expect(endActs(entry, id(21), holder, 'on').acts).toEqual(['approve', 'cancel']);
    const own = endActs(entry, id(20), holder, 'on');
    expect(own.acts).toEqual(['cancel']);
    expect(own.note).toEqual(expect.any(String));
    expect(endActs(entry, id(20), holder, 'off').acts).toEqual(['approve', 'cancel']);
    const agreed = { ...entry, end: entry.end && { ...entry.end, agreedBy: id(21) } };
    expect(endActs(agreed, id(21), holder, 'on').acts).toEqual([]);
    const reader = { permissions: ['loan_insider.view'], tenantPermissions: ['loan_insider.view'] };
    expect(endActs(without, 'me', reader, 'on').acts).toEqual([]);
  });
});

describe('the form of an entry', () => {
  const board = {
    ...NEW_INSIDER,
    memberNumber: 'GF-000001',
    capacity: 'BOARD' as const,
    effectiveFrom: '2026-01-01',
  };
  const problems = (values: typeof NEW_INSIDER) =>
    insiderFormSchema.safeParse(values).error?.issues.map(({ path }) => path.join('.')) ?? [];

  it('asks who a relative belongs to, and nobody else', () => {
    expect(problems(NEW_INSIDER)).toEqual(
      expect.arrayContaining(['memberNumber', 'capacity', 'effectiveFrom']),
    );
    expect(problems(board)).toEqual([]);
    const relative = { ...board, capacity: 'RELATED' as const };
    expect(problems(relative)).toEqual(['relatedNumber', 'relationship']);
    expect(
      problems({ ...relative, relatedNumber: 'gf-000001', relationship: 'CHILD' as const }),
    ).toEqual(['relatedNumber']);
  });

  it('sends a relation only for a relative, and a login only where there is one', () => {
    // A relation typed before the reason was changed is not sent.
    const left = { ...board, relatedNumber: 'GF-000002', relationship: 'CHILD' as const };
    expect(insiderBody(left, 'm', null)).toEqual({
      member_id: 'm',
      capacity: 'BOARD',
      effective_from: '01-01-2026',
    });
    expect(insiderBody({ ...left, capacity: 'RELATED', userId: id(20) }, 'm', 'r')).toMatchObject({
      related_to_member_id: 'r',
      relationship: 'CHILD',
      user_account_id: id(20),
    });
  });
});
