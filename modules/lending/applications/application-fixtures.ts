import type {
  Application,
  ApplicationDetail,
  Appraisal,
  Finances,
  ReviewedStage,
} from './application-contract';

const id = (n: number) => `64400000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const CAPTOR = id(11);

/** A draft that could be sent for review, for tests. */
export const applicationFixture = (change: Partial<Application> = {}): Application => ({
  id: id(101),
  number: 101,
  kind: 'NEW',
  changesLoanId: null,
  memberId: id(1),
  branchId: id(2),
  productId: id(4),
  productName: 'Normal loan',
  versionId: id(5),
  currencyCode: 'KES',
  amount: '50000.00',
  instalments: 12,
  purpose: 'School fees',
  activity: 'EDUCATION',
  insiderDeclared: false,
  creditConsent: true,
  status: 'DRAFT',
  statusReason: null,
  round: 0,
  flags: [],
  capturedBy: CAPTOR,
  capturedAt: '2026-08-31T07:30:00Z',
  submittedBy: null,
  submittedOn: null,
  decideBy: null,
  approvedAmount: null,
  decidedOn: null,
  refusalCode: null,
  offerExpiresOn: null,
  acceptedAt: null,
  rowVersion: 0,
  ...change,
});

export const stageFixture = (change: Partial<ReviewedStage> = {}): ReviewedStage => ({
  id: id(900 + (change.sequence ?? 1)),
  round: 1,
  sequence: 1,
  type: 'APPRAISAL',
  quorum: 1,
  status: 'OPEN',
  openedAt: '2026-09-01T08:00:00Z',
  closedAt: null,
  decisions: [],
  ...change,
});

export const detailFixture = (
  change: Partial<Application>,
  ...stages: ReviewedStage[]
): ApplicationDetail => ({ application: applicationFixture(change), stages });

export const financesFixture = (change: Partial<Finances> = {}): Finances => ({
  currencyCode: 'KES',
  maritalStatus: 'MARRIED',
  dependants: 3,
  income: '78000.00',
  deductions: '14500.00',
  expenses: null,
  assets: null,
  otherLoans: [{ lender: 'A bank', outstanding: '40000.00', monthlyInstalment: '4200.00' }],
  ...change,
});

export const appraisalFixture = (): Appraisal => ({
  provisional: true,
  on: '07-09-2026',
  by: null,
  currencyCode: 'KES',
  passed: false,
  findings: [],
  figures: {
    income: '90000.00',
    deductions: '18000.00',
    otherInstalments: '2000.00',
    deposits: '60000.00',
    shares: '20000.00',
    membershipMonths: 1,
    outstandingLoans: '40000.00',
    loanInstalments: '5000.00',
    loansOfProduct: 1,
    inDefault: false,
    coreCapital: '84000000.00',
  },
  principal: '60000.00',
  monthlyInstalment: '5331.00',
});
