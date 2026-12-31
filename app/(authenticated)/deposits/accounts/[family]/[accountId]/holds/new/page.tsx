import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { EmptyState } from '@/components/data-display/empty-state';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { accountToChange } from '@/modules/deposits/accounts/account-to-change';
import { familyOfSlug } from '@/modules/deposits/families';
import { LegalHoldForm } from '@/modules/deposits/requests/components/legal-hold-form';
import { REQUEST_WORDS, requestPath } from '@/modules/deposits/requests/deposit-request-rules';
import { waitingRequest } from '@/modules/deposits/requests/deposit-request-service';

const { label: TITLE, effect } = REQUEST_WORDS.PLACE_HOLD;
export const metadata: Metadata = { title: TITLE };

/** Asks to keep the amount of a court order in the account. */
export default async function NewLegalHoldPage({
  params,
}: {
  params: Promise<{ family: string; accountId: string }>;
}) {
  const { family: slug, accountId } = await params;
  const family = familyOfSlug(slug);
  if (family === null) notFound();
  const change = await accountToChange(family, accountId, TITLE);
  if (!change.ok) return change.page;
  const { account } = change.read;
  const waiting = await waitingRequest(family, accountId);
  const other = waiting.ok ? waiting.value.request : null;
  return (
    <>
      <PageHeader
        eyebrow="Deposits and savings · Account"
        title={TITLE}
        description={`${account.accountNumber} · ${account.productName}`}
      />
      {other === null ? (
        <SectionCard
          title="What the court ordered"
          description={`${effect} Nothing changes until a second person approves.`}
        >
          <LegalHoldForm
            key={accountId}
            family={family}
            accountId={accountId}
            currencyCode={account.currencyCode}
            contextOrganisationId={change.contextOrganisationId}
          />
        </SectionCard>
      ) : (
        <Paper>
          <EmptyState
            title="Another request about this account waits"
            description="Only one can wait at a time. Once it is decided, you can ask for the legal hold."
            action={
              <Link component={NextLink} href={requestPath(family, other.id)}>
                See the request
              </Link>
            }
          />
        </Paper>
      )}
    </>
  );
}
