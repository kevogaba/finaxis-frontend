import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import SavingsOutlined from '@mui/icons-material/SavingsOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { HeaderActions } from '@/components/data-display/header-actions';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { load } from '@/lib/api/load';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { familyInfo, familyOfSlug } from '@/modules/deposits/families';
import { ProductStatus } from '@/modules/deposits/products/components/product-status';
import {
  dailyInterestPath,
  newRulesPath,
  productPath,
  proposesProducts,
  TYPE_LABELS,
  versionsPath,
  viewsProducts,
} from '@/modules/deposits/products/deposit-product-rules';
import {
  getCurrentRules,
  getDepositProduct,
} from '@/modules/deposits/products/deposit-product-service';

interface DepositProductLayoutProps {
  children: ReactNode;
  params: Promise<{ family: string; productId: string }>;
}

/** A product's record: what applies now, and every version of its rules. */
export default async function DepositProductLayout({
  children,
  params,
}: DepositProductLayoutProps) {
  const { family: slug, productId } = await params;
  const family = familyOfSlug(slug);
  if (family === null) notFound();
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const eyebrow = 'Deposits and savings · Products';
  if (!viewsProducts(holder, family)) {
    return <DepositProblemPage eyebrow={eyebrow} title="Product" problem={null} />;
  }
  const [product, current] = await Promise.all([
    load(getDepositProduct(family, productId)),
    load(getCurrentRules(family, productId, holder)),
  ]);
  if (!product.ok) {
    return <DepositProblemPage eyebrow={eyebrow} title="Product" problem={product.problem} />;
  }
  const { name, code, type } = product.value;
  const { name: familyName, productsPath } = familyInfo(family);
  const proposes = proposesProducts(holder, family);
  const pending = current.ok ? current.value.pending : null;
  return (
    <>
      <RecordHero
        back={{ href: productsPath, label: 'Back to products' }}
        avatar={{ kind: 'icon', icon: <SavingsOutlined /> }}
        eyebrow={`${familyName} · Product`}
        title={name}
        subtitle={`${code} · ${TYPE_LABELS[type]}`}
        status={current.ok ? <ProductStatus current={current.value} /> : undefined}
        actions={
          proposes && current.ok && pending === null ? (
            <HeaderActions
              subject={name}
              primary={{
                id: 'rules',
                label: current.value.approved ? 'Propose new rules' : 'Set rules',
                href: newRulesPath(family, productId),
              }}
            />
          ) : undefined
        }
        note={
          proposes && pending !== null
            ? `Version ${pending.versionNumber} is waiting for approval. It must be decided or withdrawn before you can propose other rules.`
            : undefined
        }
      />
      <RecordTabs
        label="Product"
        tabs={[
          { href: productPath(family, productId), label: 'Rules' },
          { href: versionsPath(family, productId), label: 'Versions' },
          ...(family === 'savings'
            ? [{ href: dailyInterestPath(productId), label: 'Daily interest' }]
            : []),
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
