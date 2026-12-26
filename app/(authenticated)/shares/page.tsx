import { redirect } from 'next/navigation';
import { PRODUCTS_PATH } from '@/modules/shares/products/share-product-rules';

/** Shares opens on its products, its only pages so far. */
export default function SharesPage() {
  redirect(PRODUCTS_PATH);
}
