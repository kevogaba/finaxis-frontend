import type { ReactNode } from 'react';
import RequestQuoteOutlined from '@mui/icons-material/RequestQuoteOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ProductStatus } from '@/components/data-display/product-status';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordProblemPage } from '@/components/data-display/record-problem';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { TabContent } from '@/components/data-display/tab-content';
import { load } from '@/lib/api/load';
import {
  newRulesPath,
  productPath,
  PRODUCTS_PATH,
  proposesProducts,
  versionsPath,
  viewsProducts,
} from '@/modules/lending/products/loan-product-rules';
import { calculatorPath } from '@/modules/lending/products/loan-quote-rules';
import { getCurrentRules, getLoanProduct } from '@/modules/lending/products/loan-product-service';

interface LoanProductLayoutProps {
  children: ReactNode;
  params: Promise<{ productId: string }>;
}

/** A loan product's record: what applies now, and every version of its rules. */
export default async function LoanProductLayout({ children, params }: LoanProductLayoutProps) {
  const { productId } = await params;
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  const eyebrow = 'Loans · Products';
  if (!viewsProducts(holder)) {
    return <RecordProblemPage eyebrow={eyebrow} title="Product" problem={null} />;
  }
  const [product, current] = await Promise.all([
    load(getLoanProduct(productId)),
    load(getCurrentRules(productId)),
  ]);
  if (!product.ok) {
    return <RecordProblemPage eyebrow={eyebrow} title="Product" problem={product.problem} />;
  }
  const { name, code } = product.value;
  const proposes = proposesProducts(holder);
  const pending = current.ok ? current.value.pending : null;
  const offersRules = proposes && current.ok && pending === null;
  const calculates = product.value.inForceId !== null;
  return (
    <>
      <RecordHero
        back={{ href: PRODUCTS_PATH, label: 'Back to products' }}
        avatar={{ kind: 'icon', icon: <RequestQuoteOutlined /> }}
        eyebrow="Loans · Product"
        title={name}
        subtitle={code}
        status={current.ok ? <ProductStatus current={current.value} /> : undefined}
        actions={
          offersRules || calculates ? (
            <HeaderActions
              subject={name}
              primary={
                offersRules
                  ? {
                      id: 'rules',
                      label: current.value.approved ? 'Propose new rules' : 'Set rules',
                      href: newRulesPath(productId),
                    }
                  : null
              }
              secondary={
                calculates
                  ? { id: 'calculator', label: 'Calculator', href: calculatorPath(productId) }
                  : null
              }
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
          { href: productPath(productId), label: 'Rules' },
          { href: versionsPath(productId), label: 'Versions' },
        ]}
      />
      <TabContent>{children}</TabContent>
    </>
  );
}
