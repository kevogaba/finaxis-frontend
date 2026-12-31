import type { Metadata } from 'next';
import Alert from '@mui/material/Alert';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { formatBusinessDate } from '@/lib/format';
import { familyOfSlug } from '@/modules/deposits/families';
import { ProductRulesCards } from '@/modules/deposits/products/components/product-rules-cards';
import { rulesPath, viewsProducts } from '@/modules/deposits/products/deposit-product-rules';
import {
  getCurrentRules,
  getDepositProduct,
} from '@/modules/deposits/products/deposit-product-service';
import { mappingSetNames } from '@/modules/shares/products/share-product-service';

export const metadata: Metadata = { title: 'Product rules' };

interface DepositProductPageProps {
  params: Promise<{ family: string; productId: string }>;
}

/** The rules that apply today, and a word on those that come next. */
export default async function DepositProductPage({ params }: DepositProductPageProps) {
  const { family: slug, productId } = await params;
  const family = familyOfSlug(slug);
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  // The layout says why there is no record to show.
  if (family === null || !viewsProducts(holder, family)) return null;
  const [product, current] = await Promise.all([
    load(getDepositProduct(family, productId)),
    load(getCurrentRules(family, productId, holder)),
  ]);
  if (!product.ok) return null;
  if (!current.ok) {
    return (
      <Paper>
        <ErrorState problem={current.problem} />
      </Paper>
    );
  }
  const { inForce, next, pending } = current.value;
  const setName = await mappingSetNames(inForce ? [inForce.mappingSetId] : [], holder);
  return (
    <PageStack>
      {pending && (
        <Alert severity="info">
          New rules from {formatBusinessDate(pending.effectiveFrom, 'short')} wait for approval.{' '}
          <NextLink href={rulesPath(family, productId, pending.id)}>Look at the new rules</NextLink>
        </Alert>
      )}
      {next && (
        <Alert severity="info">
          Approved rules start on {formatBusinessDate(next.effectiveFrom, 'short')}.{' '}
          <NextLink href={rulesPath(family, productId, next.id)}>Look at those rules</NextLink>
        </Alert>
      )}
      {inForce ? (
        <ProductRulesCards
          rules={inForce}
          type={product.value.type}
          mappingSetName={setName(inForce.mappingSetId)}
        />
      ) : (
        <Paper>
          <EmptyState
            title="No rules in force"
            description="Members can save in this product once its rules are approved and have started."
          />
        </Paper>
      )}
    </PageStack>
  );
}
