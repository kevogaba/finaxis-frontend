import type { ReactNode } from 'react';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { HeaderActions } from '@/components/data-display/header-actions';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { PageHeader } from '@/components/shell/page-header';
import { FAMILIES, familyInfo } from '@/modules/deposits/families';
import {
  newProductPath,
  proposesProducts,
  viewsProducts,
} from '@/modules/deposits/products/deposit-product-rules';

const NEW_LABELS = { savings: 'New savings product', bosa: 'New member deposit product' } as const;

/** What members can save in, a tab for each family the reader may see. */
export default async function DepositProductsLayout({ children }: { children: ReactNode }) {
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const [first, second] = FAMILIES.filter((family) => proposesProducts(holder, family)).map(
    (family) => ({ id: family, label: NEW_LABELS[family], href: newProductPath(family) }),
  );
  return (
    <>
      <PageHeader
        eyebrow="Deposits and savings"
        title="Products"
        description="What members can save in. Someone else approves the rates and rules of each."
        actions={
          first ? (
            <HeaderActions subject="products" primary={first} secondary={second} />
          ) : undefined
        }
      />
      <RecordTabs
        label="Families of products"
        tabs={FAMILIES.filter((family) => viewsProducts(holder, family)).map((family) => ({
          href: familyInfo(family).productsPath,
          label: familyInfo(family).name,
        }))}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
