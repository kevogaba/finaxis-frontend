import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { SectionCard } from '@/components/data-display/section-card';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import { getMember } from '@/modules/members/record/member-record-service';
import { FindPayerForm } from '@/modules/shares/accounts/components/find-payer-form';
import { SharePaymentForm } from '@/modules/shares/accounts/components/share-payment-form';
import { readReceiptsOnly } from '@/modules/administration/settings/settings-service';
import { operatesTills } from '@/modules/payments/payments-permissions';
import { TakeMoneyButtons } from '@/modules/payments/receipts/components/take-money-buttons';
import {
  RECEIVE_PATH,
  receiveFromPath,
  recordsReceipts,
  TAKE_CASH_PATH,
  takeCashPath,
} from '@/modules/payments/receipts/receipt-rules';
import { paymentAt, paysForShares, recordsPayments } from '@/modules/shares/accounts/payment-rules';
import { paymentOptions } from '@/modules/shares/accounts/payment-service';
import { memberSharesPath } from '@/modules/shares/accounts/share-account-rules';

/** Never the member's name or number: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'Record a payment for shares' };

interface SharePaymentPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** A payment for shares: who is paying, then what for. */
export default async function SharePaymentPage({ searchParams }: SharePaymentPageProps) {
  const query = toSearchParams(await searchParams);
  const memberId = query.get('member') ?? '';
  const productId = query.get('product') ?? '';
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null; // the shell sends them to choose an organisation
  const holder = permissionHolder(selected.profile);
  const page = (children: ReactNode, description?: string) => (
    <>
      <PageHeader eyebrow="Shares" title="Record a payment for shares" description={description} />
      {children}
    </>
  );
  if (!recordsPayments(holder)) {
    return page(
      <Paper>
        <ForbiddenState />
      </Paper>,
    );
  }
  if ((await readReceiptsOnly(holder)) === 'on') {
    const payer = UUID_PATTERN.test(memberId) ? memberId : null;
    const cash = operatesTills(holder);
    const receives = recordsReceipts(holder);
    return page(
      <Paper>
        <EmptyState
          title="Payments for shares are taken as receipts"
          description={
            cash || receives
              ? 'Take the money as a receipt, and choose there how much of it pays for shares.'
              : 'Ask a colleague who holds a till, or who records money received.'
          }
          action={
            <TakeMoneyButtons
              cashHref={cash ? (payer ? takeCashPath(payer) : TAKE_CASH_PATH) : null}
              receiveHref={receives ? (payer ? receiveFromPath(payer) : RECEIVE_PATH) : null}
            />
          }
        />
      </Paper>,
    );
  }
  const organisationId = selected.context.organization.id;
  if (!UUID_PATTERN.test(memberId)) {
    return page(
      <SectionCard title="Who is paying?">
        <FindPayerForm contextOrganisationId={organisationId} />
      </SectionCard>,
    );
  }
  const read = await load(getMember(memberId));
  if (!read.ok) {
    return page(
      <Paper>
        <ErrorState problem={read.problem} />
      </Paper>,
    );
  }
  const member = read.value;
  const description = [member.displayName, member.memberNumber].filter(Boolean).join(' · ');
  const say = (title: string, text: string) =>
    page(
      <Paper>
        <EmptyState title={title} description={text} />
      </Paper>,
      description,
    );
  if (!paysForShares(member.status)) {
    return say(
      'This member can’t pay for shares',
      'Only an admitted member who is not leaving can add shares.',
    );
  }
  const offered = await paymentOptions(member, holder);
  if (!offered.ok) {
    return page(
      <Paper>
        <ErrorState problem={offered.problem} />
      </Paper>,
      description,
    );
  }
  const branchId = selected.context.branch?.id ?? null;
  const payable = (wanted: ReturnType<typeof paymentAt>) =>
    offered.options.filter((option) => paymentAt(holder, branchId, option.branchId) === wanted);
  const here = payable('ready');
  const elsewhere = payable('select-branch');
  const names = await resolveBranchNames(
    elsewhere.map((option) => option.branchId),
    selected.profile,
  );
  const elsewhereText = [...new Set(elsewhere.map((option) => option.branchId))]
    .map((id) => {
      const products = elsewhere
        .filter((option) => option.branchId === id)
        .map(({ name }) => name)
        .join(', ');
      return `Select ${names.get(id) ?? `Branch ${shortId(id)}`} to record a payment for ${products}.`;
    })
    .join(' ');
  if (here.length === 0) {
    if (elsewhere.length > 0) return say('Select another branch first', elsewhereText);
    if (offered.options.length > 0) {
      return say(
        'You can’t record this member’s payments',
        'Their shares are kept at a branch where you don’t have the permission to record payments.',
      );
    }
    return say(
      'Nothing to pay for yet',
      offered.partial ?? 'No share product has approved terms, so nobody can pay for shares yet.',
    );
  }
  return page(
    <SectionCard title="Payment">
      {elsewhere.length > 0 && (
        <Box sx={{ px: 4.5, pt: 4.5, maxWidth: 640 }}>
          <Alert severity="info" role="note">
            {elsewhereText}
          </Alert>
        </Box>
      )}
      <SharePaymentForm
        // The form keeps what was typed for one member only.
        key={member.id}
        memberId={member.id}
        options={here}
        productId={here.find((option) => option.productId === productId)?.productId}
        branchName={selected.context.branch?.name ?? 'this branch'}
        productNote={offered.partial}
        cancelHref={memberSharesPath(member.id)}
        contextOrganisationId={organisationId}
      />
    </SectionCard>,
    description,
  );
}
