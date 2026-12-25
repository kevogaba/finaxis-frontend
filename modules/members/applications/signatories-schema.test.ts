import { describe, expect, it } from 'vitest';
import type { Signatory } from '../record/signatories-contract';
import {
  mandateFormSchema,
  MAX_SIGNATORIES,
  noRoomForSignatory,
  signatoriesWire,
  signatoryDefaults,
  signatoryFormSchema,
} from './signatories-schema';

const ACHIENG = '1e000000-0000-4000-8000-000000000001';
const BARAKA = '1e000000-0000-4000-8000-000000000002';
const signatory = (memberId: string, role: string): Signatory => ({
  memberId,
  role,
  status: 'ACTIVE',
  counts: true,
  memberNumber: 'GF-000001',
  displayName: 'Achieng Sample',
});
const set = { mandateRule: 'ANY_TWO', signatories: [signatory(ACHIENG, 'Chair')] };
const problems = (values: unknown) =>
  Object.fromEntries(
    (signatoryFormSchema.safeParse(values).error?.issues ?? []).map((issue) => [
      issue.path.join('.'),
      issue.message,
    ]),
  );

describe('signatoryFormSchema', () => {
  it('needs the rule, the person and their role', () => {
    expect(problems(signatoryDefaults({ mandateRule: null, signatories: [] }))).toEqual({
      mandateRule: 'Choose who has to sign.',
      memberId: 'Find the person and choose them.',
      role: 'Enter their role.',
    });
  });

  it('refuses somebody who already signs, and keeps their own edit', () => {
    const adding = { ...signatoryDefaults(set), memberId: ACHIENG, role: 'Treasurer' };
    expect(problems(adding)).toEqual({
      memberId: 'This person is already a signatory. Choose somebody else.',
    });
    expect(problems(signatoryDefaults(set, set.signatories[0]))).toEqual({});
  });

  it('sends everybody, with the rule', () => {
    const values = { ...signatoryDefaults(set), memberId: BARAKA, role: ' Treasurer ' };
    expect(signatoriesWire(signatoryFormSchema.parse(values))).toEqual({
      mandate_rule: 'ANY_TWO',
      signatories: [
        { member_id: ACHIENG, role: 'Chair' },
        { member_id: BARAKA, role: 'Treasurer' },
      ],
    });
  });

  it('asks for the rule again when the stored one is not one it knows', () => {
    expect(mandateFormSchema.safeParse({ mandateRule: 'ANY_THREE', others: [] }).success).toBe(
      false,
    );
  });
});

it('says when there is no room for another', () => {
  expect(noRoomForSignatory(set.signatories)).toBeNull();
  const full = Array.from({ length: MAX_SIGNATORIES }, () => signatory(ACHIENG, 'Chair'));
  expect(noRoomForSignatory(full)).toMatch(/at most 50/);
});
