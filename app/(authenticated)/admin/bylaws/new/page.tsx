import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { withViews } from '@/auth/permission-views';
import { canAllTenantWide, permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import NextLink from '@/components/navigation/next-link';
import { PageStack } from '@/components/data-display/page-stack';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { formatBusinessDate } from '@/lib/format';
import { readFunctionalCurrency } from '@/modules/accounting/journals/account-options';
import { latestBylawVersion } from '@/modules/administration/bylaws/bylaw-service';
import { BylawLegalNotice } from '@/modules/administration/bylaws/components/bylaw-legal-notice';
import { BylawProposeForm } from '@/modules/administration/bylaws/components/bylaw-propose-form';

export const metadata: Metadata = { title: 'New by-laws' };

export default async function NewBylawsPage() {
  const selected = await getCurrentContextProfile();
  const resolved = selected.kind === 'resolved' ? selected : null;
  const holder = permissionHolder(resolved?.profile);
  const inPage = (content: ReactNode) => (
    <>
      <PageHeader
        eyebrow="Administration"
        title="New by-laws"
        description="State them as your institution adopted them. A second person approves them before they take effect."
      />
      <PageStack>{content}</PageStack>
    </>
  );
  const inPaper = (content: ReactNode) => inPage(<Paper>{content}</Paper>);

  // The nav hides this page without the code; a direct visit gets the inline state, with no read.
  if (!canAllTenantWide(holder, withViews(['bylaw.propose']))) return inPaper(<ForbiddenState />);

  const [pending, approved, currencyCode] = await Promise.all([
    load(latestBylawVersion('PENDING')),
    load(latestBylawVersion('APPROVED')),
    readFunctionalCurrency(holder, null),
  ]);
  if (!pending.ok) return inPaper(<ErrorState problem={pending.problem} />);
  if (!approved.ok) return inPaper(<ErrorState problem={approved.problem} />);

  // The platform keeps one pending version, so a second proposal would only be refused at the end.
  if (pending.value) {
    return inPaper(
      <Alert severity="info">
        <Link component={NextLink} href={`/admin/bylaws/${pending.value.id}`} color="inherit">
          Version {pending.value.versionNumber}
        </Link>{' '}
        is waiting for a decision. It must be approved, rejected or withdrawn before you can propose
        another.
      </Alert>,
    );
  }
  if (currencyCode === null) {
    return inPaper(
      <EmptyState
        title="The institution's currency couldn't be read"
        description="The entrance fee is set in the institution's currency. Refresh the page, or ask an administrator who can see its settings."
      />,
    );
  }

  return inPage(
    <>
      {approved.value && <BylawLegalNotice version={approved.value} />}
      <BylawProposeForm
        currencyCode={currencyCode}
        current={approved.value?.parameters ?? null}
        startsAfter={
          approved.value ? formatBusinessDate(approved.value.effectiveFrom, 'short') : null
        }
        contextOrganisationId={resolved?.context.organization.id}
      />
    </>,
  );
}
