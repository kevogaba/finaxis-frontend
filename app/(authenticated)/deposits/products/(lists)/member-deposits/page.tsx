import type { Metadata } from 'next';
import {
  ProductListPage,
  type ProductListPageProps,
} from '@/modules/deposits/products/components/product-list-page';

export const metadata: Metadata = { title: 'Member deposit products' };

export default function MemberDepositProductsPage(props: ProductListPageProps) {
  return <ProductListPage family="bosa" {...props} />;
}
