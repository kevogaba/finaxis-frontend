/**
 * The two families of deposits (platform ADR 0068). Savings (FOSA) can be taken out; member deposits
 * (BOSA) can't, and are only paid back when the member leaves. Each has its own routes, permissions
 * and money, so nothing here ever adds the two together.
 */
export const FAMILIES = ['savings', 'bosa'] as const;
export type DepositFamily = (typeof FAMILIES)[number];

interface FamilyInfo {
  family: DepositFamily;
  /** Its name in a sentence or a list, and `title` where a page tells the two apart. */
  name: string;
  title: string;
  /** Its segment in our addresses. */
  slug: string;
  accountsPath: string;
  productsPath: string;
  accountsApi: string;
  productsApi: string;
  versionsApi: string;
  openingsApi: string;
  requestsApi: string;
  refundsApi: string;
  offsetsApi: string;
  /** The version's own name for its product on the wire. */
  productIdKey: 'savings_product_id' | 'bosa_product_id';
  accountView: string;
  accountMaintain: string;
  accountApprove: string;
  /** Asks for and decides a loan paid from this money. */
  offsetManage: string;
  productView: string;
  productPropose: string;
  productApprove: string;
}

const INFO: Record<DepositFamily, FamilyInfo> = {
  savings: {
    family: 'savings',
    name: 'Savings',
    title: 'Savings (FOSA)',
    slug: 'savings',
    accountsPath: '/deposits/accounts',
    productsPath: '/deposits/products',
    accountsApi: '/api/v1/deposits/savings-accounts',
    productsApi: '/api/v1/tenant/savings-products',
    versionsApi: '/api/v1/tenant/savings-product-versions',
    openingsApi: '/api/v1/deposits/savings-openings',
    requestsApi: '/api/v1/deposits/savings-account-requests',
    refundsApi: '/api/v1/deposits/savings-refunds',
    offsetsApi: '/api/v1/deposits/savings-offsets',
    productIdKey: 'savings_product_id',
    accountView: 'savings.view',
    accountMaintain: 'savings.maintain',
    accountApprove: 'savings.approve',
    offsetManage: 'savings.offset',
    productView: 'savings_product.view',
    productPropose: 'savings_product.propose',
    productApprove: 'savings_product.approve',
  },
  bosa: {
    family: 'bosa',
    name: 'Member deposits',
    title: 'Member deposits (BOSA)',
    slug: 'member-deposits',
    accountsPath: '/deposits/accounts/member-deposits',
    productsPath: '/deposits/products/member-deposits',
    accountsApi: '/api/v1/deposits/bosa-accounts',
    productsApi: '/api/v1/tenant/bosa-products',
    versionsApi: '/api/v1/tenant/bosa-product-versions',
    openingsApi: '/api/v1/deposits/bosa-openings',
    requestsApi: '/api/v1/deposits/bosa-account-requests',
    refundsApi: '/api/v1/deposits/bosa-refunds',
    offsetsApi: '/api/v1/deposits/bosa-offsets',
    productIdKey: 'bosa_product_id',
    accountView: 'bosa_deposit.view',
    accountMaintain: 'bosa_deposit.maintain',
    accountApprove: 'bosa_deposit.approve',
    offsetManage: 'bosa_deposit.offset',
    productView: 'bosa_product.view',
    productPropose: 'bosa_product.propose',
    productApprove: 'bosa_product.approve',
  },
};

export const familyInfo = (family: DepositFamily): FamilyInfo => INFO[family];

/** The family an address names, or `null` for one put together by hand. */
export const familyOfSlug = (slug: string): DepositFamily | null =>
  FAMILIES.find((family) => INFO[family].slug === slug) ?? null;
