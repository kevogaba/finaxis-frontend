import type { FakeLoanApplication, FakeLoanStage } from './state.mts';

/** Ids of the applications that no loan came of yet, in the 644 block after those of the loans. */
export const applicationIdOf = (n: number) =>
  `64400000-0000-4000-8000-${String(n).padStart(12, '0')}`;

type Decision = FakeLoanStage['decisions'][number];
export interface SeededStage {
  type: FakeLoanStage['type'];
  quorum?: number;
  status?: FakeLoanStage['status'];
  decided?: Partial<Decision> & Pick<Decision, 'decided_by' | 'outcome'>;
}
export type SeededApplication = Pick<
  FakeLoanApplication,
  'number' | 'memberId' | 'branchId' | 'productId' | 'versionId' | 'amount' | 'capturedBy'
> &
  Partial<Omit<FakeLoanApplication, 'stages'>> & {
    route?: readonly SeededStage[];
  };

/** An application with what it leaves out filled in, its steps an hour apart. */
export function seededApplication(
  organisationId: string,
  { route = [], ...given }: SeededApplication,
): FakeLoanApplication {
  const at = (hour: number) => `2026-09-01T${String(8 + hour).padStart(2, '0')}:00:00Z`;
  const round = given.round ?? (route.length === 0 ? 0 : 1);
  return {
    id: applicationIdOf(given.number),
    organisationId,
    kind: 'NEW',
    changesLoanId: null,
    instalments: 12,
    purpose: null,
    sector: null,
    insider: false,
    consent: true,
    finances: null,
    status: 'DRAFT',
    statusReason: null,
    flags: [],
    capturedAt: '2026-08-31T07:30:00Z',
    submittedBy: round === 0 ? null : given.capturedBy,
    submittedOn: round === 0 ? null : '2026-09-01',
    decideBy: null,
    approvedAmount: null,
    decidedOn: null,
    refusalCode: null,
    offerExpiresOn: null,
    acceptedAt: null,
    documents: [],
    rowVersion: round,
    ...given,
    round,
    stages: route.map(({ type, quorum = 1, status = 'WAITING', decided }, index) => ({
      id: `64500000-0000-4000-8000-${String(given.number * 10 + index).padStart(12, '0')}`,
      round,
      sequence: index + 1,
      type,
      quorum,
      status,
      openedAt: status === 'WAITING' || status === 'SKIPPED' ? null : at(index),
      closedAt: ['PASSED', 'REJECTED', 'RETURNED'].includes(status) ? at(index + 1) : null,
      decisions: decided
        ? [
            {
              decided_at: at(index + 1),
              amount: given.amount,
              overridden_rules: [],
              reason: null,
              ...decided,
            },
          ]
        : [],
    })),
  };
}
