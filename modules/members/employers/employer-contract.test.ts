import { describe, expect, it } from 'vitest';
import { employerSchema } from './employer-contract';

export const WIRE = {
  id: '2a000000-0000-4000-8000-000000000002',
  code: 'SCS',
  name: 'Sample County Schools',
  check_off_code: null,
  status: 'ACTIVE',
  proposed_name: 'Sample County Schools Board',
  proposed_check_off_code: 'CS-7',
  proposed_status: null,
  proposed_by: '22222222-2222-4222-8222-222222222223',
  decided_by: null,
  decided_at: null,
  decision_reason: null,
  proposal_withdrawn: false,
  row_version: 2,
};

describe('employerSchema', () => {
  it('reads the wire’s snake_case into the names the pages use', () => {
    expect(employerSchema.parse(WIRE)).toEqual({
      id: WIRE.id,
      code: 'SCS',
      name: 'Sample County Schools',
      checkOffCode: null,
      status: 'ACTIVE',
      proposedName: 'Sample County Schools Board',
      proposedCheckOffCode: 'CS-7',
      proposedStatus: null,
      proposedBy: WIRE.proposed_by,
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      proposalWithdrawn: false,
      rowVersion: 2,
    });
  });

  it('refuses a status it does not know', () => {
    expect(employerSchema.safeParse({ ...WIRE, status: 'CLOSED' }).success).toBe(false);
  });
});
