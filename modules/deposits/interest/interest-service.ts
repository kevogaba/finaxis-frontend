import 'server-only';
import { cache } from 'react';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { fromWireDate } from '@/lib/accounting/wire-date';
import { load } from '@/lib/api/load';
import { toQueryString } from '@/lib/api/query-string';
import { apiGet } from '@/lib/api/tenant-api';
import { uuidSchema } from '@/lib/api/wire';
import { formatBusinessDate, shortId } from '@/lib/format';
import type { SelectOption } from '@/lib/countries';
import {
  getAppropriation,
  listAppropriations,
} from '@/modules/accounting/appropriations/appropriation-service';
import { listFiscalYears } from '@/modules/accounting/fiscal/fiscal-service';
import type { BylawParameters } from '@/modules/administration/bylaws/bylaw-contract';
import { latestBylawVersion } from '@/modules/administration/bylaws/bylaw-service';
import { familyInfo } from '../families';
import { formatMoney } from '../products/deposit-product-rules';
import { listDepositProducts } from '../products/deposit-product-service';
import {
  declarationPageSchema,
  declarationSchema,
  declarationSharePageSchema,
  declarationTotalsSchema,
  type DeclarationKind,
} from './interest-contract';
import {
  DECLARATIONS_API,
  declarationsApiPath,
  type DeclarationQuery,
  type ShareQuery,
} from './interest-query';

/** One page of what was declared, the newest first. */
export const listDeclarations = (kind: DeclarationKind, query: DeclarationQuery) =>
  apiGet(declarationsApiPath(kind, query), declarationPageSchema);

/** `async`, so a malformed id rejects instead of throwing past `load()`. */
export const getDeclaration = cache(async (id: string) => {
  return await apiGet(`${DECLARATIONS_API}/${uuidSchema.parse(id)}`, declarationSchema);
});
export const getDeclarationTotals = cache(async (id: string) => {
  return await apiGet(
    `${DECLARATIONS_API}/${uuidSchema.parse(id)}/totals`,
    declarationTotalsSchema,
  );
});

/** One page of what each account gets, or only of those still owed, by account number. */
export async function listShares(id: string, { owed, page, size }: ShareQuery) {
  return await apiGet(
    `${DECLARATIONS_API}/${uuidSchema.parse(id)}/allocations${toQueryString({ owed: owed ? 'true' : undefined, page, size })}`,
    declarationSharePageSchema,
  );
}

const PICKER_SIZE = 100;

export interface ProductChoices {
  options: SelectOption[];
  more: boolean;
}

/** The member deposit products: one page of 100 by code, a picker's option set (AGENTS.md). `null`
 * for a reader who may not see them, or when they couldn't be read. */
export async function interestProducts(holder: PermissionHolder): Promise<ProductChoices | null> {
  if (!canTenantWide(holder, familyInfo('bosa').productView)) return null;
  const read = await load(listDepositProducts('bosa', { page: 0, size: PICKER_SIZE }));
  if (!read.ok) return null;
  const { items, page } = read.value;
  return {
    options: items.map(({ id, name }) => ({ value: id, label: name })),
    more: page.totalItems > items.length,
  };
}

/** A product's name, or its code where the reader may not see it. */
export const productNamer =
  (products: ProductChoices | null) =>
  ({ productId, productCode }: { productId: string; productCode: string }): string =>
    products?.options.find(({ value }) => value === productId)?.label ??
    (productCode || `Product ${shortId(productId)}`);

/** The financial years that are over on `today`, the latest first: of the newest 20, a picker's
 * option set (AGENTS.md). `null` for a reader who may not see them. */
export async function endedYears(
  holder: PermissionHolder,
  today: string,
): Promise<SelectOption[] | null> {
  if (!canTenantWide(holder, 'fiscal_period.view')) return null;
  const read = await load(listFiscalYears({ page: 0, size: 20 }));
  if (!read.ok) return null;
  return read.value.items
    .filter(({ endDate }) => fromWireDate(endDate) < today)
    .map(({ id, name, endDate, status }) => ({
      value: id,
      label: `${name}, to ${formatBusinessDate(endDate, 'short')}${status.closed ? ' (books closed)' : ''}`,
    }));
}

/** What the by-laws in force say about this interest. `null` for a reader who may not see them. */
export async function interestBylaws(holder: PermissionHolder): Promise<BylawParameters | null> {
  if (!canTenantWide(holder, 'bylaw.view')) return null;
  const read = await load(latestBylawVersion('APPROVED'));
  return read.ok ? (read.value?.parameters ?? null) : null;
}

/** How many of the newest posted appropriations are looked at for an interest line. */
const LOOKED_AT = 10;

/** The surpluses that set an amount aside for this interest. The platform's list carries no lines, so
 * the newest ten are read one by one: a picker's option set (AGENTS.md). */
export async function interestSurpluses(holder: PermissionHolder): Promise<SelectOption[]> {
  if (!canTenantWide(holder, 'appropriation.view')) return [];
  const posted = await load(listAppropriations({ status: 'POSTED', page: 0, size: LOOKED_AT }));
  if (!posted.ok) return [];
  const read = await Promise.all(posted.value.items.map(({ id }) => load(getAppropriation(id))));
  return read.flatMap((each) => {
    if (!each.ok) return [];
    const { id, lines, yearEndDate, functionalCurrencyCode } = each.value;
    const line = lines?.find(({ kind }) => kind === 'DEPOSIT_INTEREST');
    return line === undefined
      ? []
      : [
          {
            value: id,
            label: `Year to ${formatBusinessDate(yearEndDate, 'short')}, ${formatMoney(line.amount, functionalCurrencyCode)} set aside`,
          },
        ];
  });
}
