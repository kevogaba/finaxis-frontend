/**
 * The two families of deposits (platform ADR 0068). Savings (FOSA) can be taken out; member deposits
 * (BOSA) can't, and are only paid back when the member leaves. Each has its own routes, permissions
 * and money, so nothing here ever adds the two together.
 */
export const FAMILIES = ['savings', 'bosa'] as const;
export type DepositFamily = (typeof FAMILIES)[number];

interface FamilyInfo {
  family: DepositFamily;
  name: string;
  /** Its segment in our addresses. */
  slug: string;
  productsPath: string;
  productsApi: string;
  versionsApi: string;
  /** The version's own name for its product on the wire. */
  productIdKey: 'savings_product_id' | 'bosa_product_id';
  productView: string;
  productPropose: string;
  productApprove: string;
}

const INFO: Record<DepositFamily, FamilyInfo> = {
  savings: {
    family: 'savings',
    name: 'Savings',
    slug: 'savings',
    productsPath: '/deposits/products',
    productsApi: '/api/v1/tenant/savings-products',
    versionsApi: '/api/v1/tenant/savings-product-versions',
    productIdKey: 'savings_product_id',
    productView: 'savings_product.view',
    productPropose: 'savings_product.propose',
    productApprove: 'savings_product.approve',
  },
  bosa: {
    family: 'bosa',
    name: 'Member deposits',
    slug: 'member-deposits',
    productsPath: '/deposits/products/member-deposits',
    productsApi: '/api/v1/tenant/bosa-products',
    versionsApi: '/api/v1/tenant/bosa-product-versions',
    productIdKey: 'bosa_product_id',
    productView: 'bosa_product.view',
    productPropose: 'bosa_product.propose',
    productApprove: 'bosa_product.approve',
  },
};

export const familyInfo = (family: DepositFamily): FamilyInfo => INFO[family];

/** The family an address names, or `null` for one put together by hand. */
export const familyOfSlug = (slug: string): DepositFamily | null =>
  FAMILIES.find((family) => INFO[family].slug === slug) ?? null;
