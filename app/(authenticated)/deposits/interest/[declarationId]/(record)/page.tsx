import { notFound } from 'next/navigation';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import { getCurrentContextProfile } from '@/auth/context-service';
import { canTenantWide, permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { ErrorState } from '@/components/data-display/error-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, formatInstant } from '@/lib/format';
import {
  INTEREST_BASIS_LABELS,
  INTEREST_SOURCE_LABELS,
} from '@/modules/administration/bylaws/bylaw-rules';
import { PaymentSteps } from '@/modules/deposits/interest/components/payment-steps';
import type { Declaration, DeclarationTotals } from '@/modules/deposits/interest/interest-contract';
import {
  paymentSteps,
  preparesInterest,
  minutePath,
  takesMinute,
  viewsInterest,
} from '@/modules/deposits/interest/interest-rules';
import { getDeclaration, getDeclarationTotals } from '@/modules/deposits/interest/interest-service';
import { formatMoney, percent } from '@/modules/deposits/products/deposit-product-rules';
import { readPeople } from '@/modules/members/changes/change-people';
import { FileDownload } from '@/modules/members/record/components/file-download';
import { DOCUMENT_REFUSALS } from '@/modules/members/record/documents-rules';

const COUNT = new Intl.NumberFormat('en-GB');

/** What it costs: the tax as today's pack has it, or as the first payment fixed it. */
function costItems(totals: DeclarationTotals, started: boolean): DescriptionItem[] {
  const money = (amount: string) => formatMoney(amount, totals.currencyCode);
  const { accounts, gross, taxPercent, tax, net, paid, owed } = totals;
  return [
    { label: 'Accounts', value: COUNT.format(accounts) },
    { label: 'Before tax', value: money(gross) },
    {
      label: taxPercent === null ? 'Tax' : `Tax ${percent(taxPercent)}`,
      value: tax === null ? 'Not in the regulatory pack yet' : money(tax),
    },
    { label: 'Members get', value: net === null ? '—' : money(net) },
    ...(started
      ? [
          { label: 'Paid', value: money(paid) },
          { label: 'Still owed', value: money(owed) },
        ]
      : []),
  ];
}

/** Who did what to it, in order. */
function historyItems(
  declaration: Declaration,
  person: (id: string) => string,
  timeZone: string,
): DescriptionItem[] {
  const by = (who: string, at: string | null) => {
    if (at === null) return person(who);
    const { date, time } = formatInstant(at, timeZone);
    return `${person(who)} · ${date} · ${time}`;
  };
  const { status, decidedBy, decidedAt, decisionReason, reversedBy, reversedOn } = declaration;
  const decided =
    status === 'WITHDRAWN'
      ? 'Taken back by'
      : status === 'REJECTED'
        ? 'Rejected by'
        : 'Approved by';
  return [
    { label: 'Declared by', value: by(declaration.declaredBy, declaration.declaredAt) },
    ...(decidedBy === null
      ? []
      : [
          {
            label: decided,
            value: `${by(decidedBy, decidedAt)}${declaration.selfApproved ? ' · approved their own' : ''}`,
          },
        ]),
    ...(decisionReason === null ? [] : [{ label: 'Reason', value: decisionReason }]),
    ...(reversedBy === null
      ? []
      : [
          {
            label: 'Undone by',
            value: `${person(reversedBy)}${reversedOn === null ? '' : ` · ${formatBusinessDate(reversedOn, 'short')}`}`,
          },
        ]),
    ...(declaration.reversalReason === null
      ? []
      : [{ label: 'Reason for undoing', value: declaration.reversalReason }]),
    {
      label: 'Declaration ID',
      value: <CopyIdButton value={declaration.id} label="Declaration ID" />,
    },
  ];
}

/** What it comes to, what is left before members are paid, and how it was worked out. */
export default async function DeclarationPage({
  params,
}: {
  params: Promise<{ declarationId: string }>;
}) {
  const { declarationId } = await params;
  if (!UUID_PATTERN.test(declarationId)) notFound();
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null;
  const { profile } = selected;
  const holder = permissionHolder(profile);
  if (!viewsInterest(holder)) return null; // the layout says so
  const read = await load(getDeclaration(declarationId)); // cached: the layout's read
  if (!read.ok) return null; // the layout renders the failure
  const declaration = read.value;
  const { kind, status, basis, source, appropriationId, yearEnd, minuteAttached } = declaration;
  const year = kind === 'YEAR';
  const [totals, person, timeZone] = await Promise.all([
    year && status !== 'DRAFT' ? load(getDeclarationTotals(declarationId)) : null,
    readPeople([declaration.declaredBy, declaration.decidedBy, declaration.reversedBy], profile),
    getOrganisationTimeZone(),
  ]);
  const approved = year && ['APPROVED', 'POSTED', 'PAYING', 'PAID'].includes(status);
  const download = minuteAttached && (
    <FileDownload
      path={`/api/tenant/deposit-interest/${declarationId}/meeting-minute`}
      name="the minute"
      fileName="general-meeting-minute"
      refusals={DOCUMENT_REFUSALS}
    />
  );
  return (
    <PageStack>
      {approved && (
        <SectionCard title={status === 'PAID' ? 'Payment' : 'Before members are paid'}>
          <PaymentSteps
            label="What is left before members are paid"
            steps={paymentSteps(declaration, totals?.ok ? totals.value : null)}
            minuteAction={
              download ||
              (takesMinute(declaration) && preparesInterest(holder) && (
                <Link component={NextLink} href={minutePath(declarationId)}>
                  Attach the minute
                </Link>
              ))
            }
          />
        </SectionCard>
      )}
      {totals && (
        <SectionCard
          title="What it comes to"
          description={
            ['PAYING', 'PAID'].includes(status)
              ? undefined
              : 'The tax is today’s, from the regulatory pack. The first payment fixes it.'
          }
        >
          {totals.ok ? (
            <DescriptionList items={costItems(totals.value, ['PAYING', 'PAID'].includes(status))} />
          ) : (
            <ErrorState problem={totals.problem} />
          )}
        </SectionCard>
      )}
      {year && (
        <SectionCard title="How it was worked out" description="As the by-laws of that year say.">
          <DescriptionList
            items={[
              { label: 'Rate', value: `${percent(declaration.ratePercent)} a year` },
              ...(basis ? [{ label: 'Worked out on', value: INTEREST_BASIS_LABELS[basis] }] : []),
              ...(source ? [{ label: 'Paid from', value: INTEREST_SOURCE_LABELS[source] }] : []),
              ...(appropriationId && canTenantWide(holder, 'appropriation.view')
                ? [
                    {
                      label: 'Surplus',
                      value: (
                        <Link
                          component={NextLink}
                          href={`/accounting/appropriations/${appropriationId}`}
                        >
                          How it was shared out
                        </Link>
                      ),
                    },
                  ]
                : []),
              ...(source === 'EXPENSE' && yearEnd
                ? [{ label: 'Recorded on', value: formatBusinessDate(yearEnd, 'short') }]
                : []),
            ]}
          />
        </SectionCard>
      )}
      {!approved && download && (
        <SectionCard
          title="Minute of the general meeting"
          description="It shows that the members agreed to the rate."
        >
          <Box sx={{ p: 4.5 }}>{download}</Box>
        </SectionCard>
      )}
      <SectionCard title="Details" description={`Who declared and decided it (${timeZone}).`}>
        <DescriptionList items={historyItems(declaration, person, timeZone)} />
      </SectionCard>
    </PageStack>
  );
}
