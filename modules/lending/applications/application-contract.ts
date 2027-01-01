import { z } from 'zod';
import { businessDateSchema, instantSchema, pageSchema, uuidSchema } from '@/lib/api/wire';
import { LOAN_KINDS } from '../loans/loan-contract';
import { STAGE_TYPES as POLICY_STAGES, FLAGS } from '../policies/policy-contract';
import { ROUTE_STAGES, RULE_TYPES, SECURITY_KINDS } from '../products/loan-product-contract';

/**
 * Applications for loans, their files, what they are checked against and who looked at them (platform
 * #608, #610 and #613, ADR 0069). Money is a decimal string in the loan's currency. The applicant's
 * finances and an appraisal are read on their own, because the platform records each reading.
 */

export const APPLICATION_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'IN_REVIEW',
  'APPROVED',
  'OFFERED',
  'ACCEPTED',
  'DISBURSED',
  'REJECTED',
  'WITHDRAWN',
  'EXPIRED',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** The product's own stages come first, then those of the approval rule. */
export const REVIEW_STAGES = [...ROUTE_STAGES, ...POLICY_STAGES] as const;
export type ReviewStage = (typeof REVIEW_STAGES)[number];

export const STAGE_STATUSES = [
  'WAITING',
  'OPEN',
  'PASSED',
  'REJECTED',
  'RETURNED',
  'SKIPPED',
] as const;
export type StageStatus = (typeof STAGE_STATUSES)[number];

export const OUTCOMES = ['CONFIRM', 'RECOMMEND', 'APPROVE', 'REJECT', 'RETURN'] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const REFUSAL_CODES = [
  'INCOME_TOO_LOW',
  'DEPOSITS_TOO_LOW',
  'SHARES_TOO_LOW',
  'MEMBERSHIP_TOO_SHORT',
  'TOO_MUCH_DEBT',
  'REPAYMENT_HISTORY',
  'SECURITY_INSUFFICIENT',
  'INFORMATION_NOT_PROVEN',
  'PURPOSE_NOT_FINANCED',
  'FUNDS_NOT_AVAILABLE',
  'OTHER',
] as const;
export type RefusalCode = (typeof REFUSAL_CODES)[number];

/** The product's checks, and two of the law that nobody may set aside. */
export const CHECKS = [...RULE_TYPES, 'SINGLE_BORROWER', 'IN_DEFAULT'] as const;
export type Check = (typeof CHECKS)[number];

export const MARITAL_STATUSES = ['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED'] as const;
export type MaritalStatus = (typeof MARITAL_STATUSES)[number];

export const applicationSchema = z
  .object({
    id: uuidSchema,
    application_number: z.number().int(),
    kind: z.enum(LOAN_KINDS),
    changes_loan_id: uuidSchema.nullable(),
    member_id: uuidSchema,
    branch_id: uuidSchema,
    loan_product_id: uuidSchema,
    loan_product_name: z.string(),
    loan_product_version_id: uuidSchema,
    currency_code: z.string(),
    requested_amount: z.string(),
    instalments: z.number().int(),
    purpose: z.string().nullable(),
    /** A code of the institution's; the platform has no list (LG-8). */
    economic_sector: z.string().nullable(),
    insider_declared: z.boolean().nullable(),
    credit_consent: z.boolean().nullable(),
    status: z.enum(APPLICATION_STATUSES),
    status_reason: z.string().nullable(),
    round: z.number().int(),
    flags: z.array(z.enum(FLAGS)),
    captured_by: uuidSchema.nullable(),
    captured_at: instantSchema,
    submitted_by: uuidSchema.nullable(),
    submitted_on: businessDateSchema.nullable(),
    decide_by: businessDateSchema.nullable(),
    approved_amount: z.string().nullable(),
    decided_on: businessDateSchema.nullable(),
    refusal_code: z.enum(REFUSAL_CODES).nullable(),
    offer_expires_on: businessDateSchema.nullable(),
    accepted_at: instantSchema.nullable(),
    row_version: z.number().int(),
  })
  .transform((application) => ({
    id: application.id,
    number: application.application_number,
    kind: application.kind,
    changesLoanId: application.changes_loan_id,
    memberId: application.member_id,
    branchId: application.branch_id,
    productId: application.loan_product_id,
    productName: application.loan_product_name,
    versionId: application.loan_product_version_id,
    currencyCode: application.currency_code,
    amount: application.requested_amount,
    instalments: application.instalments,
    purpose: application.purpose,
    activity: application.economic_sector,
    insiderDeclared: application.insider_declared,
    creditConsent: application.credit_consent,
    status: application.status,
    /** Why it was last sent back, refused or withdrawn. */
    statusReason: application.status_reason,
    round: application.round,
    flags: application.flags,
    capturedBy: application.captured_by,
    capturedAt: application.captured_at,
    submittedBy: application.submitted_by,
    submittedOn: application.submitted_on,
    decideBy: application.decide_by,
    approvedAmount: application.approved_amount,
    decidedOn: application.decided_on,
    refusalCode: application.refusal_code,
    offerExpiresOn: application.offer_expires_on,
    acceptedAt: application.accepted_at,
    rowVersion: application.row_version,
  }));
export type Application = z.output<typeof applicationSchema>;
export const applicationPageSchema = pageSchema(applicationSchema);

const stageSchema = z
  .object({
    id: uuidSchema,
    round: z.number().int(),
    sequence: z.number().int(),
    stage_type: z.enum(REVIEW_STAGES),
    quorum: z.number().int(),
    status: z.enum(STAGE_STATUSES),
    opened_at: instantSchema.nullable(),
    closed_at: instantSchema.nullable(),
    decisions: z.array(
      z
        .object({
          decided_by: uuidSchema,
          decided_at: instantSchema,
          outcome: z.enum(OUTCOMES),
          amount: z.string(),
          overridden_rules: z.array(z.enum(CHECKS)),
          reason: z.string().nullable(),
        })
        .transform((decision) => ({
          by: decision.decided_by,
          at: decision.decided_at,
          outcome: decision.outcome,
          amount: decision.amount,
          overridden: decision.overridden_rules,
          reason: decision.reason,
        })),
    ),
  })
  .transform((stage) => ({
    id: stage.id,
    round: stage.round,
    sequence: stage.sequence,
    type: stage.stage_type,
    quorum: stage.quorum,
    status: stage.status,
    openedAt: stage.opened_at,
    closedAt: stage.closed_at,
    decisions: stage.decisions,
  }));
export type ReviewedStage = z.output<typeof stageSchema>;

export const applicationDetailSchema = z.object({
  application: applicationSchema,
  stages: z.array(stageSchema),
});
export type ApplicationDetail = z.output<typeof applicationDetailSchema>;

const otherLoanSchema = z
  .object({ lender: z.string(), outstanding: z.string(), monthly_instalment: z.string() })
  .transform((loan) => ({
    lender: loan.lender,
    outstanding: loan.outstanding,
    monthlyInstalment: loan.monthly_instalment,
  }));

/** `null` for what was not stated; an empty list of other loans says that there are none. */
export const financesSchema = z
  .object({
    currency_code: z.string(),
    marital_status: z.enum(MARITAL_STATUSES).nullable(),
    dependants: z.number().int().nullable(),
    monthly_income: z.string().nullable(),
    monthly_deductions: z.string().nullable(),
    monthly_expenses: z.string().nullable(),
    assets_value: z.string().nullable(),
    other_loans: z.array(otherLoanSchema).nullable(),
  })
  .transform((finances) => ({
    currencyCode: finances.currency_code,
    maritalStatus: finances.marital_status,
    dependants: finances.dependants,
    income: finances.monthly_income,
    deductions: finances.monthly_deductions,
    expenses: finances.monthly_expenses,
    assets: finances.assets_value,
    otherLoans: finances.other_loans,
  }));
export type Finances = z.output<typeof financesSchema>;

/** The ones staff add and, in `-12`, the agreement the member signed. */
export const DOCUMENT_TYPES = [
  'APPLICATION_FORM',
  'PROOF_OF_INCOME',
  'EMPLOYER_CONFIRMATION',
  'MINUTE',
  'AGREEMENT',
  'OTHER',
] as const;
export type LoanDocumentType = (typeof DOCUMENT_TYPES)[number];

export const loanDocumentsSchema = z
  .object({
    row_version: z.number().int(),
    /** Whether the reader may open them. */
    may_open: z.boolean(),
    documents: z.array(
      z
        .object({
          id: uuidSchema,
          document_type: z.enum(DOCUMENT_TYPES),
          content_type: z.string(),
          size_bytes: z.number().int(),
          added_by: uuidSchema,
          added_at: instantSchema,
        })
        .transform((document) => ({
          id: document.id,
          type: document.document_type,
          contentType: document.content_type,
          sizeBytes: document.size_bytes,
          addedBy: document.added_by,
          addedAt: document.added_at,
        })),
    ),
  })
  .transform((files) => ({
    rowVersion: files.row_version,
    mayOpen: files.may_open,
    documents: files.documents,
  }));
export type LoanDocuments = z.output<typeof loanDocumentsSchema>;
export type LoanDocument = LoanDocuments['documents'][number];

export const appraisalSchema = z
  .object({
    /** Worked out for the reader now; nobody has signed it. */
    provisional: z.boolean(),
    appraised_on: businessDateSchema,
    appraised_by: uuidSchema.nullable(),
    currency_code: z.string(),
    passed: z.boolean(),
    findings: z.array(
      z.object({
        rule: z.enum(CHECKS),
        limit: z.string().nullable(),
        source: z.enum(['PRODUCT', 'BYLAW', 'LAW']),
        passed: z.boolean(),
        overridable: z.boolean(),
      }),
    ),
    figures: z
      .object({
        monthly_income: z.string().nullable(),
        monthly_deductions: z.string(),
        other_instalments: z.string(),
        deposits: z.string(),
        share_capital: z.string(),
        membership_months: z.number().int(),
        outstanding_loans: z.string(),
        loan_instalments: z.string(),
        loans_of_product: z.number().int(),
        in_default: z.boolean(),
        core_capital: z.string(),
      })
      .transform((figures) => ({
        income: figures.monthly_income,
        deductions: figures.monthly_deductions,
        otherInstalments: figures.other_instalments,
        deposits: figures.deposits,
        shares: figures.share_capital,
        membershipMonths: figures.membership_months,
        outstandingLoans: figures.outstanding_loans,
        loanInstalments: figures.loan_instalments,
        loansOfProduct: figures.loans_of_product,
        inDefault: figures.in_default,
        coreCapital: figures.core_capital,
      })),
    principal: z.string(),
    monthly_instalment: z.string(),
  })
  .transform((appraisal) => ({
    provisional: appraisal.provisional,
    on: appraisal.appraised_on,
    by: appraisal.appraised_by,
    currencyCode: appraisal.currency_code,
    passed: appraisal.passed,
    findings: appraisal.findings,
    figures: appraisal.figures,
    principal: appraisal.principal,
    monthlyInstalment: appraisal.monthly_instalment,
  }));
export type Appraisal = z.output<typeof appraisalSchema>;
export type Finding = Appraisal['findings'][number];

export const securitySchema = z.object({
  met: z.boolean(),
  security: z.array(
    z
      .object({
        kind: z.enum(SECURITY_KINDS),
        cover_percent: z.string(),
        state: z.enum(['MET', 'NOT_MET', 'NOT_AVAILABLE']),
        reasons: z.array(z.string()),
      })
      .transform((finding) => ({
        kind: finding.kind,
        coverPercent: finding.cover_percent,
        state: finding.state,
        reasons: finding.reasons,
      })),
  ),
});
export type SecurityCheck = z.output<typeof securitySchema>;

/** What every change to an application answers. */
export const applicationChangedSchema = z.object({ id: uuidSchema });
