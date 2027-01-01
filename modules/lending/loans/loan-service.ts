import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { toWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { listLoanProducts } from '../products/loan-product-service';
import {
  clearanceSchema,
  deductionPageSchema,
  instalmentPageSchema,
  loanChangePageSchema,
  loanMovementPageSchema,
  loanPageSchema,
  loanPayoutPageSchema,
  loanSchema,
  loanStatementSchema,
  repaymentOutlookSchema,
} from './loan-contract';
import { arrearsSummarySchema } from './late-loans';
import { loansApiPath, type LoanQuery } from './loan-query';
import { LOANS_API } from './loan-rules';

interface Paging {
  page: number;
  size: number;
}

const path = (loanId: string) => `${LOANS_API}/${uuidSchema.parse(loanId)}`;
const paged = ({ page, size }: Paging) => toQueryString({ page, size });

/** One page of the loans of the branches the reader may view, the newest first. */
export const listLoans = (query: LoanQuery) => apiGet(loansApiPath(query), loanPageSchema);

/** How many loans are late and what is overdue on them, by how late they are. */
export const getArrearsSummary = (branchId?: string) =>
  apiGet(
    `${LOANS_API}/arrears-summary${toQueryString({ branch_id: branchId })}`,
    arrearsSummarySchema,
  );

/** One loan, read once per request. `async`, so a malformed id rejects instead of throwing past
 * `load()`. */
export const getLoan = cache(async (loanId: string) => {
  return await apiGet(path(loanId), loanSchema);
});

/** One page of a plan of payments, in order. */
export async function listInstalments(loanId: string, plan: number, { page, size }: Paging) {
  return await apiGet(
    `${path(loanId)}/schedule${toQueryString({ schedule_version: plan, page, size })}`,
    instalmentPageSchema,
  );
}

/** One page of what happened, the newest first. The interest of each day is not among it. */
export async function listLoanMovements(loanId: string, query: Paging) {
  return await apiGet(`${path(loanId)}/movements${paged(query)}`, loanMovementPageSchema);
}

export async function listLoanPayouts(loanId: string, query: Paging) {
  return await apiGet(`${path(loanId)}/disbursements${paged(query)}`, loanPayoutPageSchema);
}

/** The plans that a decision replaced, the newest first. */
export async function listLoanChanges(loanId: string, query: Paging) {
  return await apiGet(`${path(loanId)}/changes${paged(query)}`, loanChangePageSchema);
}

/** The months in which an employer paid something else than asked, the latest first. */
export async function listDeductions(loanId: string, query: Paging) {
  return await apiGet(`${path(loanId)}/deductions${paged(query)}`, deductionPageSchema);
}

/** What closes a running loan today. */
export async function getClearance(loanId: string) {
  return await apiGet(`${path(loanId)}/clearance`, clearanceSchema);
}

/** What paying this much would do to a running loan today. */
export async function getRepaymentOutlook(loanId: string, amount: string) {
  return await apiGet(
    `${path(loanId)}/repayment-outlook${toQueryString({ amount })}`,
    repaymentOutlookSchema,
  );
}

export interface StatementQuery {
  /** ISO dates, both included. */
  from: string;
  to: string;
  cursor: string | null;
  size: number;
}

/** One page of the loan itself between two dates, the oldest first. The cursor is sealed for this
 * reader, loan and window. */
export async function getLoanStatement(loanId: string, query: StatementQuery) {
  return await apiGet(
    `${path(loanId)}/statement${toQueryString({
      from: toWireDate(query.from),
      to: toWireDate(query.to),
      cursor: query.cursor ?? undefined,
      size: query.size,
    })}`,
    loanStatementSchema,
  );
}

/** The Product filter's options: the first 100 loan products by code, or `null` for a reader who may
 * not see products. */
export async function loanProductChoices(holder: PermissionHolder) {
  if (!canTenantWide(holder, 'loan_product.view')) return null;
  const read = await load(listLoanProducts({ page: 0, size: 100 }));
  if (!read.ok) return null;
  const { items, page } = read.value;
  return {
    products: items.map(({ id, name }) => ({ id, name })),
    more: page.totalItems > items.length,
  };
}
