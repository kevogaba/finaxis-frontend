import 'server-only';
import type { PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import type { DepositFamily } from '../families';
import type { ProductType } from '../products/deposit-product-contract';
import { viewsProducts } from '../products/deposit-product-rules';
import { listDepositProducts, rulesOf } from '../products/deposit-product-service';
import { listDepositAccounts } from './deposit-account-service';

/** Something that can be opened for a member now. */
export interface OpeningOption {
  productId: string;
  name: string;
  type: ProductType;
  currencyCode: string;
}

/** An institution has a few products: more than these in a family can't be chosen here, and the form
 * says so. Each needs a read of its rules, because the list names none. */
const PRODUCTS = 20;

/**
 * What can be opened for the member in one family: each product with rules in force, less the member
 * deposits they already hold, because a member has one account of each.
 */
async function familyOptions(family: DepositFamily, memberId: string, holder: PermissionHolder) {
  if (!viewsProducts(holder, family)) return { options: [], note: 'unread' as const };
  const [products, held] = await Promise.all([
    load(listDepositProducts(family, { page: 0, size: PRODUCTS })),
    family === 'bosa' ? load(listDepositAccounts(family, { memberId, page: 0, size: 100 })) : null,
  ]);
  if (!products.ok) return { options: [], note: 'unread' as const };
  const { items, page } = products.value;
  const has = new Set(held?.ok ? held.value.items.map(({ productId }) => productId) : []);
  const open = items.filter(({ id }) => !has.has(id));
  const rules = await rulesOf(
    family,
    open.map(({ id }) => id),
    holder,
  );
  return {
    // A product whose rules couldn't be read stays: the platform decides.
    options: open
      .filter(({ id }) => rules.get(id)?.inForce !== null)
      .map(({ id, name, type, currencyCode }): OpeningOption => ({
        productId: id,
        name,
        type,
        currencyCode,
      })),
    note: page.totalItems > items.length ? ('more' as const) : null,
  };
}

const NOTES = {
  unread: 'Some products are missing, because they could not be read.',
  more: `Only the first ${String(PRODUCTS)} savings products and the first ${String(PRODUCTS)} member deposit products are listed.`,
};

export async function openingOptions(
  families: readonly DepositFamily[],
  memberId: string,
  holder: PermissionHolder,
): Promise<{ options: OpeningOption[]; note: string | null }> {
  const read = await Promise.all(families.map((family) => familyOptions(family, memberId, holder)));
  const missing = (['unread', 'more'] as const).find((note) =>
    read.some((family) => family.note === note),
  );
  return {
    options: read.flatMap(({ options }) => options),
    note: missing === undefined ? null : NOTES[missing],
  };
}
