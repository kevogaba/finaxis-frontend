import type { Metadata } from 'next';
import Alert from '@mui/material/Alert';
import Paper from '@mui/material/Paper';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import { load } from '@/lib/api/load';
import { formatMoney } from '@/modules/deposits/products/deposit-product-rules';
import { MoveMoneyForm } from '@/modules/deposits/transfers/components/move-money-form';
import {
  accountLabel,
  mostToMove,
  movingRefusals,
} from '@/modules/deposits/transfers/transfer-rules';
import { memberDestinations, movesToOthers } from '@/modules/deposits/transfers/transfer-service';
import { savingsPage } from '@/modules/deposits/withdrawals/savings-page';
import { TRANSFER } from '@/modules/deposits/withdrawals/withdrawal-rules';
import { signersOf } from '@/modules/deposits/withdrawals/withdrawal-service';

const TITLE = 'Move money';
export const metadata: Metadata = { title: TITLE };

/** Moves savings into another account inside the society. */
export default async function MoveMoneyPage({
  params,
}: {
  params: Promise<{ family: string; accountId: string }>;
}) {
  const read = await savingsPage({
    params,
    title: TITLE,
    code: TRANSFER,
    refusal: "Your role doesn't let you move money at this branch.",
    blockedBy: movingRefusals,
  });
  if (!read.ok) return read.page;
  const { account, outlook, holder } = read;
  const [found, toOthers, signers] = await Promise.all([
    load(memberDestinations(account, holder)),
    movesToOthers(holder),
    signersOf(account.memberId, outlook),
  ]);
  if (!found.ok) return read.page(<ErrorState problem={found.problem} />);
  const { destinations, outOfReach, more } = found.value;
  if (destinations.length === 0 && !toOthers) {
    return read.page(
      <Paper>
        <EmptyState
          title="There is no other account to move money to"
          description={
            outOfReach > 0
              ? 'The member’s other accounts are kept at another branch, and your role doesn’t let you move money between branches.'
              : 'Open another account for the member first.'
          }
        />
      </Paper>,
    );
  }
  const most = mostToMove(outlook);
  return read.page(
    <PageStack>
      {(outOfReach > 0 || more) && (
        <Alert severity="info" role="note">
          {outOfReach > 0
            ? 'The member’s accounts at other branches are left out, because your role doesn’t let you move money between branches.'
            : 'Not all of the member’s accounts could be listed here.'}
        </Alert>
      )}
      <SectionCard
        title="Transfer"
        description={`The account can give ${formatMoney(most, account.currencyCode)} now.`}
      >
        <MoveMoneyForm
          key={account.id}
          from={{ id: account.id, label: accountLabel(account), memberId: account.memberId }}
          currencyCode={account.currencyCode}
          most={most}
          destinations={destinations}
          toOthers={toOthers}
          signers={signers}
          requiredSignatories={outlook.requiredSignatories}
          contextOrganisationId={read.contextOrganisationId}
        />
      </SectionCard>
    </PageStack>,
  );
}
