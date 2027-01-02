import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import type { LoanRules, LoanVersion } from '../products/loan-product-contract';
import { waitsForSecurity } from '../products/loan-product-rules';
import { listLoanProducts, rulesOf } from '../products/loan-product-service';
import {
  applicationDetailSchema,
  applicationPageSchema,
  appraisalSchema,
  financesSchema,
  loanDocumentsSchema,
  securitySchema,
  type Application,
  type ReviewStage,
} from './application-contract';
import { applicationsApiPath, type ApplicationQuery } from './application-query';
import { APPLICATIONS_API, openStage } from './application-rules';
import type { LoanOnForm } from './components/application-fields';

const path = (id: string) => `${APPLICATIONS_API}/${uuidSchema.parse(id)}`;

/** One page of the applications of the branches the reader may view. */
export const listApplications = (query: ApplicationQuery) =>
  apiGet(applicationsApiPath(query), applicationPageSchema);

/** One application and who looked at it, read once per request. `async`, so a malformed id rejects
 * instead of throwing past `load()`. */
export const getApplication = cache(async (id: string) => {
  return await apiGet(path(id), applicationDetailSchema);
});

/** What the applicant earns and owes. The platform records each reading, so a page reads it only to
 * show it. */
export const getFinances = cache(async (id: string) => {
  return await apiGet(`${path(id)}/finances`, financesSchema);
});

export const getPapers = cache(async (id: string) => {
  return await apiGet(`${path(id)}/documents`, loanDocumentsSchema);
});

/** What the loan was or would be checked against. Each reading is recorded. */
export async function getAppraisal(id: string, amount?: string) {
  return await apiGet(`${path(id)}/appraisal${toQueryString({ amount })}`, appraisalSchema);
}

export async function getSecurity(id: string) {
  return await apiGet(`${path(id)}/security`, securitySchema);
}

/** The stage each application in review is at, one read a row because the list names none (LG-7). One
 * that can't be read is left out. */
export async function openStages(
  applications: readonly Application[],
): Promise<ReadonlyMap<string, ReviewStage>> {
  const reads = await Promise.all(
    applications
      .filter(({ status }) => status === 'IN_REVIEW')
      .map(async ({ id }) => {
        const read = await load(getApplication(id));
        const stage = read.ok ? openStage(read.value) : undefined;
        return stage === undefined ? [] : ([[id, stage.type]] as const);
      }),
  );
  return new Map(reads.flat());
}

/** A product somebody can apply for now, with the rules in force. */
export interface ApplyOption extends LoanOnForm {
  productId: string;
  name: string;
  rules: LoanRules;
}

/** What the form takes from a product's rules in force, which sending an application is judged by. */
export const termsOnForm = (version: LoanVersion, currencyCode: string): LoanOnForm => ({
  ...{ versionId: version.id, currencyCode, rules: version.rules },
  cannotBeSecured: waitsForSecurity(version.rules),
});

/** An institution has a few products: more than these can't be chosen here, and the form says so. */
const PRODUCTS = 20;

/** The first loan products with rules in force, one read of the rules each (LG-1). */
export async function applyOptions(
  holder: PermissionHolder,
): Promise<{ options: ApplyOption[]; note: string | null }> {
  const read = canTenantWide(holder, 'loan_product.view')
    ? await load(listLoanProducts({ page: 0, size: PRODUCTS }))
    : null;
  if (!read?.ok) {
    return {
      options: [],
      note: "The loan products can't be read. Writing an application down needs the permission to view them.",
    };
  }
  const { items, page } = read.value;
  const rules = await rulesOf(items);
  return {
    options: items.flatMap(({ id, name, currencyCode }) => {
      const current = rules.get(id)?.inForce;
      return current
        ? [{ productId: id, name, ...termsOnForm(current, currencyCode), rules: current.rules }]
        : [];
    }),
    note:
      page.totalItems > items.length
        ? `Only the first ${PRODUCTS} loan products are listed.`
        : rules.size < items.length
          ? 'Some products are missing, because their rules could not be read.'
          : null,
  };
}
