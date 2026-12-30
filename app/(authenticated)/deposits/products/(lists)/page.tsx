import type { Metadata } from 'next';
import {
  ProductListPage,
  type ProductListPageProps,
} from '@/modules/deposits/products/components/product-list-page';

export const metadata: Metadata = { title: 'Savings products' };

export default function SavingsProductsPage(props: ProductListPageProps) {
  return <ProductListPage family="savings" {...props} />;
}
