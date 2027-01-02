import type { Policy, Stage } from './policy-contract';

/** Test data: an approval for small loans, the committee above it, and the board for insiders. */
export const stageFixture = (over: Partial<Stage> = {}): Stage => ({
  sequence: 1,
  type: 'APPROVAL',
  above: '0.00',
  upTo: null,
  flags: [],
  scope: 'TENANT',
  quorum: 1,
  rejection: 'ANY_REJECTS',
  override: false,
  ...over,
});

export const stagesFixture = (): Stage[] => [
  stageFixture({ upTo: '100000.00', scope: 'BRANCH' }),
  stageFixture({
    sequence: 2,
    type: 'COMMITTEE',
    above: '100000.00',
    quorum: 3,
    rejection: 'MAJORITY',
    override: true,
  }),
  stageFixture({
    sequence: 3,
    type: 'BOARD',
    flags: ['INSIDER'],
    quorum: 2,
    rejection: 'MAJORITY',
  }),
];

export const policyFixture = (over: Partial<Policy> = {}): Policy => ({
  id: '64000000-0000-4000-8000-000000000031',
  code: 'STANDARD',
  name: 'Standard loans',
  versionNumber: 1,
  effectiveFrom: '01-01-2026',
  effectiveTo: null,
  currencyCode: 'KES',
  stages: stagesFixture(),
  status: 'APPROVED',
  proposedBy: 'maker',
  proposedAt: '2026-07-02T09:00:00Z',
  decidedBy: 'checker',
  decidedAt: '2026-07-03T09:00:00Z',
  decisionReason: null,
  ...over,
});
