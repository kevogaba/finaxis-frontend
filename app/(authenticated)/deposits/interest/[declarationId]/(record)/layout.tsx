import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import PercentOutlined from '@mui/icons-material/PercentOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { RecordHero } from '@/components/data-display/record-hero';
import { RecordTabs } from '@/components/data-display/record-tabs';
import { StatusChip } from '@/components/data-display/status-chip';
import { TabContent } from '@/components/data-display/tab-content';
import { load } from '@/lib/api/load';
import { UUID_PATTERN } from '@/lib/api/wire';
import { isSameUser } from '@/modules/administration/approvals/maker-checker';
import { switchForOwn } from '@/modules/administration/settings/settings-service';
import { DepositProblemPage } from '@/modules/deposits/components/deposit-problem';
import { InterestActionsMenu } from '@/modules/deposits/interest/components/interest-actions-menu';
import {
  approvalEffect,
  declarationPath,
  declarationStatus,
  declarationTitle,
  INTEREST_PATH,
  interestActs,
  isWorking,
  LEAVING_RATES_PATH,
  paymentEffect,
  rateText,
  sharesPath,
  viewsInterest,
} from '@/modules/deposits/interest/interest-rules';
import {
  getDeclaration,
  getDeclarationTotals,
  interestProducts,
  productNamer,
} from '@/modules/deposits/interest/interest-service';
import { KeepCurrent } from '@/modules/members/imports/components/keep-current';

export const metadata: Metadata = { title: 'Interest declared' };

const EYEBROW = 'Deposits and savings · Yearly interest';

/** One declaration: what it is, what can be done with it and its tabs. */
export default async function DeclarationLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ declarationId: string }>;
}) {
  const { declarationId } = await params;
  if (!UUID_PATTERN.test(declarationId)) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const { profile, context } = selected;
  const holder = permissionHolder(profile);
  if (!viewsInterest(holder)) {
    return <DepositProblemPage eyebrow={EYEBROW} title="Interest" problem={null} />;
  }
  const read = await load(getDeclaration(declarationId));
  if (!read.ok) {
    return <DepositProblemPage eyebrow={EYEBROW} title="Interest" problem={read.problem} />;
  }
  const declaration = read.value;
  const { kind, status, declaredBy, minuteAttached } = declaration;
  const leaving = kind === 'INTERIM';
  const asks = status === 'PENDING' || status === 'POSTED';
  const [totals, products, secondPerson] = await Promise.all([
    leaving || status === 'DRAFT' ? null : load(getDeclarationTotals(declarationId)),
    interestProducts(holder),
    switchForOwn(asks && isSameUser(declaredBy, profile.user_id), 'deposit_interest', holder),
  ]);
  const cost = totals?.ok ? totals.value : null;
  const { acts, note } = interestActs(
    declaration,
    cost,
    { userId: profile.user_id, holder },
    secondPerson,
  );
  const shown = declarationStatus(declaration);
  return (
    <>
      {isWorking(declaration) && <KeepCurrent />}
      <RecordHero
        back={
          leaving
            ? { href: LEAVING_RATES_PATH, label: 'Back to rates' }
            : { href: INTEREST_PATH, label: 'Back to yearly interest' }
        }
        avatar={{ kind: 'icon', icon: <PercentOutlined /> }}
        eyebrow={EYEBROW}
        title={declarationTitle(declaration, productNamer(products)(declaration))}
        subtitle={rateText(declaration)}
        status={<StatusChip value={status} label={shown.label} tone={shown.tone} />}
        actions={
          acts.length > 0 && (
            <InterestActionsMenu
              declarationId={declarationId}
              acts={acts}
              leaving={leaving}
              minuteAttached={minuteAttached}
              paidBefore={status === 'PAYING'}
              approval={
                cost
                  ? approvalEffect(cost)
                  : 'Members who leave from that day on earn this rate until the year’s own rate is declared.'
              }
              payment={cost ? paymentEffect(cost, status) : ''}
              contextOrganisationId={context.organization.id}
            />
          )
        }
        note={note}
      />
      {!leaving && (
        <RecordTabs
          label="Interest sections"
          tabs={[
            { href: declarationPath(declarationId), label: 'Summary' },
            { href: sharesPath(declarationId), label: 'Members' },
          ]}
        />
      )}
      <TabContent>{children}</TabContent>
    </>
  );
}
