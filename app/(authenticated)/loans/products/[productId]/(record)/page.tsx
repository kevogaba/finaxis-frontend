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
import { LoanRulesCards } from '@/modules/lending/products/components/loan-rules-cards';
import { rulesPath, viewsProducts } from '@/modules/lending/products/loan-product-rules';
import {
  getCurrentRules,
  getLoanProduct,
  policyNames,
} from '@/modules/lending/products/loan-product-service';
import { mappingSetNames } from '@/modules/shares/products/share-product-service';

export const metadata: Metadata = { title: 'Product rules' };

interface LoanProductPageProps {
  params: Promise<{ productId: string }>;
}

/** The rules that apply today, and a word on those that come next. */
export default async function LoanProductPage({ params }: LoanProductPageProps) {
  const { productId } = await params;
  const selected = await getCurrentContextProfile();
  const holder = permissionHolder(selected.kind === 'resolved' ? selected.profile : undefined);
  // The layout says why there is no record to show.
  if (!viewsProducts(holder)) return null;
  const [product, current] = await Promise.all([
    load(getLoanProduct(productId)),
    load(getCurrentRules(productId)),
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
  const [setName, policyName] = await Promise.all([
    mappingSetNames(inForce ? [inForce.rules.mappingSetId] : [], holder),
    policyNames(inForce ? [inForce.rules.policyId] : [], holder),
  ]);
  return (
    <PageStack>
      {pending && (
        <Alert severity="info">
          New rules from {formatBusinessDate(pending.effectiveFrom, 'short')} wait for approval.{' '}
          <NextLink href={rulesPath(productId, pending.id)}>Look at the new rules</NextLink>
        </Alert>
      )}
      {next && (
        <Alert severity="info">
          Approved rules start on {formatBusinessDate(next.effectiveFrom, 'short')}.{' '}
          <NextLink href={rulesPath(productId, next.id)}>Look at those rules</NextLink>
        </Alert>
      )}
      {inForce ? (
        <LoanRulesCards
          rules={inForce.rules}
          currencyCode={inForce.currencyCode}
          names={{
            mappingSet: setName(inForce.rules.mappingSetId),
            policy: policyName(inForce.rules.policyId),
          }}
        />
      ) : (
        <Paper>
          <EmptyState
            title="No rules in force"
            description="Members can borrow under this product once its rules are approved and have started."
          />
        </Paper>
      )}
    </PageStack>
  );
}
