import {
  canActAtBranch,
  canAllAtBranch,
  canAnywhere,
  type PermissionHolder,
} from '@/auth/permissions';
import { withViews } from '@/auth/permission-views';
import { humanizeEnum, type StatusTone } from '@/components/data-display/status-chip';
import { compareAmounts, subtractAmounts, sumAmounts } from '@/lib/accounting/money';
import { formatBusinessDate } from '@/lib/format';
import { businessDateDay, isoToBusinessDate } from '@/lib/business-date';
import type { RuleItem } from '@/lib/rule-changes';
import type { MemberStanding } from '@/modules/members/kyc/kyc-contract';
import { standingLimits } from '@/modules/members/kyc/kyc-rules';
import { KIND_LABELS as LOAN_KIND_LABELS, reschedules } from '../loans/loan-rules';
import { KIND_LABELS as APPLICANT_LABELS, STAGE_TYPE_LABELS } from '../policies/policy-rules';
import { CHECK_LABELS, formatMoney, percent } from '../products/loan-product-rules';
import type {
  Application,
  ApplicationDetail,
  ApplicationStatus,
  Appraisal,
  Check,
  Finances,
  Finding,
  LoanDocument,
  LoanDocumentType,
  MaritalStatus,
  Outcome,
  RefusalCode,
  ReviewedStage,
  ReviewStage,
  SecurityCheck,
  StageStatus,
} from './application-contract';

export const APPLICATIONS_API = '/api/v1/loan-applications';
export const APPLICATIONS_PATH = '/loans/applications';
export const WAITING_PATH = `${APPLICATIONS_PATH}/waiting`;
export const TO_PAY_PATH = `${APPLICATIONS_PATH}/to-pay`;
export const NEW_APPLICATION_PATH = `${APPLICATIONS_PATH}/new`;
/** Only the member's id goes in the address (ADR 0062 P11). */
export const applyPath = (memberId: string) => `${NEW_APPLICATION_PATH}?member=${memberId}`;
export const applicationPath = (id: string) => `${APPLICATIONS_PATH}/${id}`;
export const requestPath = (id: string) => `${applicationPath(id)}/request`;
export const checksPath = (id: string) => `${applicationPath(id)}/checks`;
export const papersPath = (id: string) => `${applicationPath(id)}/papers`;
export const addPaperPath = (id: string) => `${papersPath(id)}/new`;
export const decidePath = (id: string) => `${applicationPath(id)}/decide`;
export const editLoanPath = (id: string) => `${applicationPath(id)}/edit/loan`;
export const editIncomePath = (id: string) => `${applicationPath(id)}/edit/income`;
export const editOtherLoansPath = (id: string) => `${applicationPath(id)}/edit/other-loans`;
export const paperFilePath = (id: string, documentId: string) =>
  `/api/tenant/loan-applications/${id}/documents/${documentId}`;

export const CAPTURE = 'loan_application.capture';
export const FINANCES_VIEW = 'loan_finances.view';

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  DRAFT: 'Being written',
  SUBMITTED: 'Sent for review',
  IN_REVIEW: 'In review',
  APPROVED: 'Approved',
  OFFERED: 'Offered to the member',
  ACCEPTED: 'Agreed, to pay out',
  DISBURSED: 'Paid out',
  REJECTED: 'Refused',
  WITHDRAWN: 'Withdrawn',
  EXPIRED: 'The offer ran out',
};
const TONES: Record<ApplicationStatus, StatusTone> = {
  DRAFT: 'default',
  SUBMITTED: 'info',
  IN_REVIEW: 'info',
  APPROVED: 'success',
  OFFERED: 'warning',
  ACCEPTED: 'warning',
  DISBURSED: 'success',
  REJECTED: 'error',
  WITHDRAWN: 'default',
  EXPIRED: 'default',
};
/** What the last two states are called where no money is paid out. */
const WITHOUT_MONEY: Partial<Record<ApplicationStatus, string>> = {
  ACCEPTED: 'Agreed, to start',
  DISBURSED: 'Started',
};
export const statusLabel = ({ status, kind }: Pick<Application, 'status' | 'kind'>): string =>
  (reschedules(kind) ? WITHOUT_MONEY[status] : undefined) ?? STATUS_LABELS[status];
export const applicationChip = (application: Pick<Application, 'status' | 'kind'>) => ({
  label: statusLabel(application),
  tone: TONES[application.status],
});

export const REVIEW_STAGE_LABELS: Record<ReviewStage, string> = {
  APPRAISAL: 'Appraisal',
  EMPLOYER_CONFIRMATION: 'Employer’s confirmation',
  SECURITY_CONFIRMATION: 'Security check',
  ...STAGE_TYPE_LABELS,
};
export const STAGE_STATUS_LABELS: Record<StageStatus, string> = {
  WAITING: 'Not started',
  OPEN: 'Now',
  PASSED: 'Done',
  REJECTED: 'Refused',
  RETURNED: 'Sent back',
  SKIPPED: 'Not needed',
};
export const STAGE_TONES: Record<StageStatus, StatusTone> = {
  WAITING: 'default',
  OPEN: 'info',
  PASSED: 'success',
  REJECTED: 'error',
  RETURNED: 'warning',
  SKIPPED: 'default',
};
export const OUTCOME_LABELS: Record<Outcome, string> = {
  CONFIRM: 'Confirmed',
  RECOMMEND: 'Recommended',
  APPROVE: 'Approved',
  REJECT: 'Refused',
  RETURN: 'Sent back',
};
export const REFUSAL_LABELS: Record<RefusalCode, string> = {
  INCOME_TOO_LOW: 'Income too low for the payments',
  DEPOSITS_TOO_LOW: 'Deposits too low for the amount',
  SHARES_TOO_LOW: 'Too few shares',
  MEMBERSHIP_TOO_SHORT: 'A member for too short a time',
  TOO_MUCH_DEBT: 'Too many other debts',
  REPAYMENT_HISTORY: 'Earlier loans were not repaid well',
  SECURITY_INSUFFICIENT: 'Not enough security',
  INFORMATION_NOT_PROVEN: 'Something stated was not proven',
  PURPOSE_NOT_FINANCED: 'The institution does not lend for this purpose',
  FUNDS_NOT_AVAILABLE: 'The institution has no money to lend now',
  OTHER: 'Another reason',
};
export const MARITAL_LABELS: Record<MaritalStatus, string> = {
  SINGLE: 'Single',
  MARRIED: 'Married',
  DIVORCED: 'Divorced or living apart',
  WIDOWED: 'Widowed',
};

/** The activities on offer. The platform takes any code and has no list of its own (LG-8). */
const ACTIVITY_LABELS: Readonly<Record<string, string>> = {
  AGRICULTURE: 'Farming and livestock',
  TRADE: 'Trade',
  MANUFACTURING: 'Making goods',
  TRANSPORT: 'Transport',
  HOUSING: 'Building, buying or repairing a home',
  EDUCATION: 'Education',
  HEALTH: 'Health',
  FINANCE: 'Finance and investment',
  CONSUMPTION: 'Household needs',
  OTHER: 'Something else',
};
export const ACTIVITIES = Object.entries(ACTIVITY_LABELS).map(([value, label]) => ({
  value,
  label,
}));
export const activityLabel = (code: string): string =>
  Object.hasOwn(ACTIVITY_LABELS, code) ? (ACTIVITY_LABELS[code] ?? code) : humanizeEnum(code);

export const PAPER_LABELS: Record<LoanDocumentType, string> = {
  APPLICATION_FORM: 'Signed application form',
  PROOF_OF_INCOME: 'Proof of income',
  EMPLOYER_CONFIRMATION: "Employer's letter",
  MINUTE: 'Minute of the meeting',
  AGREEMENT: 'Signed agreement',
  OTHER: 'Something else',
};
const DRAFT_PAPERS: readonly LoanDocumentType[] = ['APPLICATION_FORM', 'PROOF_OF_INCOME', 'OTHER'];
const REVIEW_PAPERS: readonly LoanDocumentType[] = ['EMPLOYER_CONFIRMATION', 'MINUTE'];
export const PAPERS_MAX = 20;

const FILE_KINDS: Readonly<Record<string, string>> = {
  'image/jpeg': 'JPEG image',
  'image/png': 'PNG image',
  'application/pdf': 'PDF',
};
export function paperSummary({ contentType, sizeBytes }: LoanDocument): string {
  const kilobytes = Math.max(1, Math.round(sizeBytes / 1024));
  const size = kilobytes < 1024 ? `${kilobytes} KB` : `${(kilobytes / 1024).toFixed(1)} MB`;
  return `${FILE_KINDS[contentType] ?? 'File'}, ${size}`;
}

/** Whether the holder writes applications down somewhere. */
export const capturesSomewhere = (holder: PermissionHolder): boolean =>
  withViews([CAPTURE]).every((code) => canAnywhere(holder, code));
/** What a person needs to decide at each step. */
export const STAGE_CODES: Record<ReviewStage, string> = {
  EMPLOYER_CONFIRMATION: 'loan.appraise',
  APPRAISAL: 'loan.appraise',
  SECURITY_CONFIRMATION: 'loan.appraise',
  RECOMMENDATION: 'loan.recommend',
  APPROVAL: 'loan.approve',
  COMMITTEE: 'loan.committee_approve',
  BOARD: 'loan.board_approve',
};
export const decidesSomewhere = (holder: PermissionHolder): boolean =>
  Object.values(STAGE_CODES).some((code) => canAnywhere(holder, code));
/** An application belongs to the member's home branch. Nothing is posted, so the selected branch only
 * has to give the permission. */
export const capturesAt = (holder: PermissionHolder, branchId: string): boolean =>
  canActAtBranch(holder, CAPTURE, branchId);

type Sighted = Pick<Application, 'status' | 'capturedBy' | 'branchId'>;
const isOwnDraft = ({ status, capturedBy }: Sighted, userId: string | undefined) =>
  status === 'DRAFT' && userId !== undefined && capturedBy === userId;

/** Who may see what the applicant earns and owes: whoever holds the code at the branch, and the
 * person still writing it down. */
export const seesFinances = (
  application: Sighted,
  userId: string | undefined,
  holder: PermissionHolder,
): boolean =>
  isOwnDraft(application, userId) ||
  canAllAtBranch(holder, withViews([FINANCES_VIEW]), application.branchId);

/** Only the person who wrote it down changes what it says. */
export const editsApplication = (
  application: Sighted,
  userId: string | undefined,
  holder: PermissionHolder,
): boolean => isOwnDraft(application, userId) && capturesAt(holder, application.branchId);

const WITHDRAWN_FROM: readonly ApplicationStatus[] = ['DRAFT', 'IN_REVIEW', 'OFFERED', 'ACCEPTED'];

export interface ApplicationActs {
  edit: boolean;
  submit: boolean;
  withdraw: boolean;
  /** What can be attached now. */
  papers: readonly LoanDocumentType[];
}

export function applicationActs(
  application: Sighted,
  userId: string | undefined,
  holder: PermissionHolder,
): ApplicationActs {
  const captures = capturesAt(holder, application.branchId);
  const edit = editsApplication(application, userId, holder);
  return {
    edit,
    submit: captures && application.status === 'DRAFT',
    withdraw: captures && WITHDRAWN_FROM.includes(application.status),
    papers: edit
      ? DRAFT_PAPERS
      : captures && application.status === 'IN_REVIEW'
        ? REVIEW_PAPERS
        : [],
  };
}

/** What stops an application from being sent for review. */
const NO_LOAN = ['SUSPENDED', 'EXITING', 'KYC_EXPIRED', 'SIGNATORIES_INSUFFICIENT'];
/** Why this member can't have a loan now, a sentence each. */
export const loanLimits = ({
  status,
  restrictions,
}: Pick<MemberStanding, 'status' | 'restrictions'>): string[] => [
  ...(['EXITED', 'NOT_ADMITTED'].includes(status) ? ['They are not a member now.'] : []),
  ...standingLimits(restrictions.filter((code) => NO_LOAN.includes(code))),
];

/** The stages of the round the application is in, in order. */
export const stagesNow = ({ application, stages }: ApplicationDetail): ReviewedStage[] =>
  stages
    .filter(({ round }) => round === application.round)
    .toSorted((a, b) => a.sequence - b.sequence);
export const openStage = (detail: ApplicationDetail): ReviewedStage | undefined =>
  stagesNow(detail).find(({ status }) => status === 'OPEN');

const daysFrom = (from: string, to: string): number | null => {
  const [start, end] = [businessDateDay(from), businessDateDay(to)];
  return start === null || end === null ? null : end - start;
};
const daysText = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

/** How near the last day to decide is, where that matters. `today` is an ISO date. */
export function decideByText(
  { decideBy, status }: Pick<Application, 'decideBy' | 'status'>,
  today: string | null,
): { text: string; late: boolean } | null {
  const now = today === null ? null : isoToBusinessDate(today);
  if (decideBy === null || now === null || status !== 'IN_REVIEW') return null;
  const left = daysFrom(now, decideBy);
  if (left === null || left > 1) return null;
  if (left < 0) return { text: `${daysText(-left)} over`, late: true };
  return { text: left === 0 ? 'Today' : 'Tomorrow', late: false };
}

/** What the record's heading adds to the status. */
export function applicationNote(detail: ApplicationDetail): string | undefined {
  const { application } = detail;
  const day = (date: string) => formatBusinessDate(date, 'short');
  const stage = openStage(detail);
  if (application.status === 'IN_REVIEW') {
    return [
      stage && `Now at: ${REVIEW_STAGE_LABELS[stage.type].toLowerCase()}.`,
      application.decideBy && `Decide by ${day(application.decideBy)}.`,
    ]
      .filter(Boolean)
      .join(' ');
  }
  if (application.status === 'OFFERED' && application.offerExpiresOn !== null) {
    return `The member can agree until ${day(application.offerExpiresOn)}.`;
  }
  if (application.status === 'ACCEPTED') {
    return reschedules(application.kind)
      ? 'The member agreed. The new payments haven’t started yet.'
      : 'The member agreed. The money isn’t paid out yet.';
  }
  if (application.status === 'REJECTED' && application.refusalCode !== null) {
    return `${REFUSAL_LABELS[application.refusalCode]}.`;
  }
  return undefined;
}

/** What was asked for. */
export const requestItems = (application: Application): RuleItem[] => [
  { label: 'Loan', value: application.productName },
  ...(application.kind === 'NEW'
    ? []
    : [{ label: 'What changes', value: LOAN_KIND_LABELS[application.kind] }]),
  {
    label: reschedules(application.kind) ? 'Repaid, at most' : 'Amount',
    value: formatMoney(application.amount, application.currencyCode),
  },
  { label: 'Number of payments', value: String(application.instalments) },
  { label: 'What it is for', value: application.purpose ?? 'Not stated' },
  {
    label: 'Kind of activity',
    value: application.activity === null ? 'Not stated' : activityLabel(application.activity),
  },
  {
    label: 'On the board or staff, or a relative',
    value: yesNo(application.insiderDeclared),
  },
  { label: 'Agrees to the credit check', value: yesNo(application.creditConsent) },
  ...(application.flags.length === 0
    ? []
    : [
        {
          label: 'Needs extra care',
          value: application.flags.map((flag) => APPLICANT_LABELS[flag]).join(', '),
        },
      ]),
];
const yesNo = (stated: boolean | null) =>
  stated === null ? 'Not asked yet' : stated ? 'Yes' : 'No';

/** What is left of the income after what was stated, or `null` where the income was not. */
export function leftOver({ income, deductions, expenses, otherLoans }: Finances): string | null {
  if (income === null) return null;
  return subtractAmounts(
    income,
    sumAmounts([
      deductions ?? '0',
      expenses ?? '0',
      ...(otherLoans ?? []).map(({ monthlyInstalment }) => monthlyInstalment),
    ]),
  );
}

export function financeItems(finances: Finances): RuleItem[] {
  const money = (amount: string | null) =>
    amount === null ? 'Not stated' : formatMoney(amount, finances.currencyCode);
  const left = leftOver(finances);
  return [
    { label: 'Income each month', value: money(finances.income) },
    { label: 'Taken off the pay', value: money(finances.deductions) },
    { label: 'Household costs each month', value: money(finances.expenses) },
    ...(left === null ? [] : [{ label: 'Left each month', value: money(left) }]),
    { label: 'Worth of what they own', value: money(finances.assets) },
    {
      label: 'Marital status',
      value:
        finances.maritalStatus === null ? 'Not stated' : MARITAL_LABELS[finances.maritalStatus],
    },
    {
      label: 'People who depend on them',
      value: finances.dependants === null ? 'Not stated' : String(finances.dependants),
    },
  ];
}

export const CHECK_NAMES: Record<Check, string> = {
  ...CHECK_LABELS,
  SINGLE_BORROWER: 'Share of the institution’s core capital',
  IN_DEFAULT: 'No loan in default',
};
export const SOURCE_NAMES: Record<Finding['source'], string> = {
  PRODUCT: "The product's rules",
  BYLAW: 'The by-laws',
  LAW: 'The law',
};

/** Limits beside what the member has, for each rule the loan is checked against. */
export function findingCells(
  { rule, limit }: Finding,
  { figures, principal, monthlyInstalment, currencyCode }: Appraisal,
): { asks: string; has: string } {
  const money = (amount: string) => formatMoney(amount, currencyCode);
  const all = money(sumAmounts([figures.outstandingLoans, principal]));
  const count = (value: string | null) => (value === null ? 0 : Number(value));
  switch (rule) {
    case 'DEPOSIT_MULTIPLE':
      return {
        asks: `All loans up to ${limit ?? ''} times the deposits`,
        has: `${all} of loans, ${money(figures.deposits)} of deposits`,
      };
    case 'NET_PAY': {
      if (figures.income === null) return { asks: keeps(limit), has: 'No income stated' };
      const taken = [figures.deductions, figures.otherInstalments, figures.loanInstalments];
      const left = subtractAmounts(figures.income, sumAmounts([...taken, monthlyInstalment]));
      return {
        asks: keeps(limit),
        has: `${money(left)} left of ${money(figures.income)}`,
      };
    }
    case 'TENURE':
      return {
        asks: `A member for ${monthsText(count(limit))}`,
        has: monthsText(figures.membershipMonths),
      };
    case 'SHARES':
      return { asks: `Shares of ${money(limit ?? '0')}`, has: money(figures.shares) };
    case 'EXISTING_LOANS':
      return {
        asks: `At most ${limit ?? ''} loans of this product`,
        has: `${figures.loansOfProduct} running`,
      };
    case 'SINGLE_BORROWER':
      return {
        asks: `All loans up to ${percent(limit ?? '0')} of core capital`,
        has: `${all} of ${money(figures.coreCapital)}`,
      };
    case 'IN_DEFAULT':
      return {
        asks: 'No loan in default',
        has: figures.inDefault ? 'A loan is in default' : 'None in default',
      };
  }
}
const keeps = (limit: string | null) => `${percent(limit ?? '0')} of the income is left each month`;
const monthsText = (count: number) => `${count} ${count === 1 ? 'month' : 'months'}`;

const SECURITY_REASONS: Readonly<Record<string, string>> = {
  DEPOSITS_TOO_LOW: 'Their free deposits are less than the part of the loan they have to cover.',
};
export function securityText({ state, reasons }: SecurityCheck['security'][number]): string {
  if (state === 'MET') return 'There is enough.';
  if (state === 'NOT_AVAILABLE') {
    return 'This can’t be confirmed in the system yet, so the application waits at the security stage.';
  }
  const said = reasons.map((code) => SECURITY_REASONS[code] ?? `${humanizeEnum(code)}.`);
  return said.length === 0 ? 'There is not enough.' : said.join(' ');
}

/** One thing an application needs before it is sent for review. */
export interface ChecklistItem {
  id: 'loan' | 'insider' | 'consent' | 'finances' | 'form' | 'income' | 'member';
  title: string;
  text: string;
  /** `check` is for what nobody can tick off from here. */
  state: 'done' | 'missing' | 'check';
  href?: string;
  linkLabel?: string;
}

/** What is there and what is missing, before an application is sent for review. What the applicant
 * earns is not read for it, because the platform records each reading. */
export function checklist(
  application: Application,
  papers: readonly Pick<LoanDocument, 'type'>[] | null,
  standing: Pick<MemberStanding, 'status' | 'restrictions'> | null,
): ChecklistItem[] {
  const { id } = application;
  const loan = { href: editLoanPath(id), linkLabel: 'Change' };
  const paper = (type: LoanDocumentType, item: 'form' | 'income'): ChecklistItem => {
    const count = papers?.filter((each) => each.type === type).length ?? 0;
    return {
      id: item,
      title: PAPER_LABELS[type],
      text:
        papers === null
          ? 'The papers can’t be read now.'
          : count > 0
            ? 'Attached.'
            : 'Not attached. The people who decide will want to see it.',
      state: papers === null ? 'check' : count > 0 ? 'done' : 'missing',
      href: `${addPaperPath(id)}?type=${type}`,
      linkLabel: 'Attach',
    };
  };
  const limits = standing === null ? [] : loanLimits(standing);
  return [
    {
      id: 'loan',
      title: 'The loan',
      text: `${formatMoney(application.amount, application.currencyCode)} over ${application.instalments} payments${application.purpose === null ? '. What it is for is not stated.' : `, for: ${application.purpose}`}`,
      state: application.purpose === null ? 'check' : 'done',
      ...loan,
    },
    {
      id: 'insider',
      title: 'On the board or staff, or a relative',
      text:
        application.insiderDeclared === null
          ? 'Ask the member. This must be answered.'
          : application.insiderDeclared
            ? 'Yes. The stricter rules for insiders apply.'
            : 'No.',
      state: application.insiderDeclared === null ? 'missing' : 'done',
      ...loan,
    },
    {
      id: 'consent',
      title: 'Agrees to the credit check',
      text: application.creditConsent ? 'Yes.' : 'The member has to agree before this can go on.',
      state: application.creditConsent ? 'done' : 'missing',
      ...loan,
    },
    {
      id: 'finances',
      title: 'Income and other loans',
      text: 'Check them under Request. Some checks can’t be passed without an income.',
      state: 'check',
      href: requestPath(id),
      linkLabel: 'Open',
    },
    paper('APPLICATION_FORM', 'form'),
    paper('PROOF_OF_INCOME', 'income'),
    {
      id: 'member',
      title: 'The member can have a loan',
      text:
        standing === null
          ? 'Their standing can’t be read now. It is checked when you send this.'
          : limits.length === 0
            ? 'Nothing stands in the way.'
            : limits.join(' '),
      state: standing === null ? 'check' : limits.length === 0 ? 'done' : 'missing',
      href: `/members/${application.memberId}`,
      linkLabel: 'Open member',
    },
  ];
}

/** Whether nothing that the platform insists on is missing. Papers are for the people who decide. */
export const readyToSend = (items: readonly ChecklistItem[]): boolean =>
  items.every(({ id, state }) => state !== 'missing' || id === 'form' || id === 'income');

/** Who did what, the latest first. */
export function takingPart({ application, stages }: ApplicationDetail) {
  const decided = stages.flatMap((stage) =>
    stage.decisions.map((decision) => ({
      key: `${stage.id}-${decision.by}`,
      by: decision.by,
      at: decision.at,
      did: `${REVIEW_STAGE_LABELS[stage.type]}: ${OUTCOME_LABELS[decision.outcome].toLowerCase()}`,
      amount: compareAmounts(decision.amount, application.amount) === 0 ? null : decision.amount,
      overridden: decision.overridden.map((rule) => CHECK_NAMES[rule]),
      reason: decision.reason,
    })),
  );
  const wrote =
    application.capturedBy === null
      ? []
      : [
          {
            key: 'captured',
            by: application.capturedBy,
            at: application.capturedAt as string | null,
            did: 'Wrote the application down',
            amount: null,
            overridden: [] as string[],
            reason: null,
          },
        ];
  const order = (at: string | null) => (at === null ? 0 : Date.parse(at));
  return [...decided, ...wrote].toSorted((a, b) => order(b.at) - order(a.at));
}

/** What an application for one member already waits for, so nobody writes a second by mistake. */
const OVER: readonly ApplicationStatus[] = ['DISBURSED', 'REJECTED', 'WITHDRAWN', 'EXPIRED'];
export const isOpen = ({ status }: Pick<Application, 'status'>): boolean => !OVER.includes(status);
