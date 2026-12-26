import 'server-only';
import { canTenantWide, type PermissionHolder } from '@/auth/permissions';
import { load } from '@/lib/api/load';
import type { MemberRecord } from '@/modules/members/record/member-record-contract';
import { getCurrentTerms, listShareProducts } from '../products/share-product-service';
import { SHARE_ACCOUNT_VIEW, SHARE_PRODUCT_VIEW } from '../shares-permissions';
import { listShareAccounts } from './share-account-service';

/** What a member can pay for, with what the form needs to say what the payment leaves. */
export interface PaymentOption {
  productId: string;
  name: string;
  currencyCode: string;
  /** What the account holds now: nothing before the first payment, and `null` where the member may
   * have an account at a branch this person can't view. */
  paid: string | null;
  /** One share, or `undefined` where the terms can't be read. */
  price?: string;
  branchId: string;
}

/** An institution has a few share products: more than these can't be chosen here, and the form says so. */
const PRODUCTS = 20;

/**
 * What the member can pay for: every product with approved terms, or only those they already hold
 * where the products can't be read. An account stays in the branch it opened in, and a first payment
 * opens one in the member's home branch.
 */
export async function paymentOptions(
  member: Pick<MemberRecord, 'id' | 'homeBranchId'>,
  holder: PermissionHolder,
) {
  // An account keeps its branch when its member moves, so a branch-scoped reader may not be shown it.
  const seesEveryAccount = canTenantWide(holder, SHARE_ACCOUNT_VIEW);
  const readsProducts = canTenantWide(holder, SHARE_PRODUCT_VIEW);
  const [held, listed] = await Promise.all([
    load(listShareAccounts({ memberId: member.id, page: 0, size: 100 })),
    readsProducts ? load(listShareProducts({ page: 0, size: PRODUCTS })) : null,
  ]);
  if (!held.ok) return { ok: false as const, problem: held.problem };
  const accounts = new Map(held.value.items.map((account) => [account.productId, account]));
  const products = listed?.ok
    ? listed.value.items.map(({ id, name, currencyCode }) => ({ id, name, currencyCode }))
    : held.value.items.map(({ productId, productName, currencyCode }) => ({
        id: productId,
        name: productName,
        currencyCode,
      }));
  const options = await Promise.all(
    products.map(async ({ id, name, currencyCode }): Promise<PaymentOption[]> => {
      const account = accounts.get(id);
      if (account?.status === 'CLOSED') return [];
      const terms = readsProducts ? await load(getCurrentTerms(id)) : null;
      // Nobody can pay for shares that have no price yet.
      if (terms?.ok && terms.value.approved === null) return [];
      return [
        {
          productId: id,
          name,
          currencyCode,
          paid: account?.paidAmount ?? (seesEveryAccount ? '0' : null),
          price: terms?.ok ? terms.value.approved?.parValue : undefined,
          branchId: account?.branchId ?? member.homeBranchId,
        },
      ];
    }),
  );
  return {
    ok: true as const,
    options: options.flat(),
    /** Set where some products are missing from the options. */
    partial: listed?.ok
      ? listed.value.page.totalItems > products.length
        ? `Only the first ${String(PRODUCTS)} products are listed.`
        : null
      : 'Only products this member already holds are listed, because the share products could not be read.',
  };
}
