import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { DescriptionList } from '@/components/data-display/description-list';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { convertAmount } from '@/lib/accounting/money';
import { load } from '@/lib/api/load';
import { toSearchParams } from '@/lib/api/query-string';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatBusinessDate, shortId } from '@/lib/format';
import { resolveBranchNames } from '@/modules/accounting/journals/journal-service';
import {
  applicationPath,
  capturesAt,
  capturesSomewhere,
  isOpen,
  loanLimits,
  statusLabel,
} from '@/modules/lending/applications/application-rules';
import { applyOptions, listApplications } from '@/modules/lending/applications/application-service';
import { NewApplicationForm } from '@/modules/lending/applications/components/application-forms';
import { FindBorrowerForm } from '@/modules/lending/applications/components/find-borrower-form';
import { changeKindOf, changeNote, toCover } from '@/modules/lending/changes/change-rules';
import { changeOptions } from '@/modules/lending/changes/change-service';
import {
  isRunning,
  KIND_LABELS,
  memberLoansPath,
  reschedules,
} from '@/modules/lending/loans/loan-rules';
import { getLoan, listLoans } from '@/modules/lending/loans/loan-service';
import { getStanding } from '@/modules/members/kyc/kyc-service';
import { getMember } from '@/modules/members/record/member-record-service';

/** Never whose loan: a title is kept in the browser's history. */
export const metadata: Metadata = { title: 'New application' };

/** The newest applications of the member, among which an open one is looked for. */
const LATEST = 20;

interface NewApplicationPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/** Writing an application down: for whom, then what they ask for. */
export default async function NewApplicationPage({ searchParams }: NewApplicationPageProps) {
  const query = toSearchParams(await searchParams);
  const loanId = query.get('loan') ?? '';
  const kind = UUID_PATTERN.test(loanId) ? changeKindOf(query.get('kind')) : null;
  const selected = await getCurrentContextProfile();
  if (selected.kind !== 'resolved') return null; // the shell sends them to choose an organisation
  const holder = permissionHolder(selected.profile);
  const page = (children: ReactNode, description?: string) => (
    <>
      <PageHeader
        eyebrow="Loans · Applications"
        title={kind === null ? 'New application' : 'Change a loan'}
        description={description}
      />
      {children}
    </>
  );
  if (!capturesSomewhere(holder)) {
    return page(
      <Paper>
        <ForbiddenState />
      </Paper>,
    );
  }
  const contextOrganisationId = selected.context.organization.id;
  // The loan says whose it is, so the address names nobody else.
  const changed = kind === null ? null : await load(getLoan(loanId));
  if (changed && !changed.ok) {
    return page(
      <Paper>
        <ErrorState problem={changed.problem} />
      </Paper>,
    );
  }
  const loan = changed?.value ?? null;
  const memberId = loan?.memberId ?? query.get('member') ?? '';
  if (!UUID_PATTERN.test(memberId)) {
    return page(
      <SectionCard title="Who asks for the loan?">
        <FindBorrowerForm contextOrganisationId={contextOrganisationId} />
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
  const description = [
    member.displayName,
    member.memberNumber,
    ...(kind !== null && loan ? [KIND_LABELS[kind], loan.loanNumber] : []),
  ]
    .filter(Boolean)
    .join(' · ');
  const say = (title: string, text: string) =>
    page(
      <Paper>
        <EmptyState title={title} description={text} />
      </Paper>,
      description,
    );
  if (!capturesAt(holder, member.homeBranchId)) {
    return say(
      'You can’t write this member’s application down',
      'An application belongs to the member’s home branch, where you don’t have the permission.',
    );
  }
  if (loan && !isRunning(loan)) {
    return say(
      'This loan no longer runs',
      'It was repaid or undone, so there is nothing to change.',
    );
  }
  const [standing, loans, applications, { options, note }, branches] = await Promise.all([
    load(getStanding(memberId)),
    load(listLoans({ memberId, status: 'ACTIVE', page: 0, size: 1 })),
    load(listApplications({ memberId, page: 0, size: LATEST })),
    kind !== null && loan ? changeOptions(kind, loan, holder) : applyOptions(holder),
    resolveBranchNames([member.homeBranchId], selected.profile),
  ]);
  const limits = standing.ok ? loanLimits(standing.value) : [];
  if (limits.length > 0) {
    return say('This member can’t have a loan now', limits.join(' '));
  }
  if (options.length === 0) {
    return say(
      loan ? 'This can’t be asked for' : 'Nothing to apply for',
      note ?? 'No loan product has rules in force yet.',
    );
  }
  const openOnes = applications.ok ? applications.value.items.filter(isOpen) : [];
  const pending = loan && openOnes.find(({ changesLoanId }) => changesLoanId === loan.id);
  if (pending) {
    return page(
      <Paper>
        <EmptyState
          title="A change of this loan is already asked for"
          description="Finish that application or withdraw it before writing another."
          action={
            <Link component={NextLink} href={applicationPath(pending.id)}>
              {`Application ${pending.number}`}
            </Link>
          }
        />
      </Paper>,
      description,
    );
  }
  const open = loan ? undefined : openOnes[0];
  const running = loans.ok ? loans.value.page.totalItems : null;
  return page(
    <PageStack>
      <SectionCard title="The member">
        <DescriptionList
          items={[
            {
              label: 'Member since',
              value: member.admittedOn ? formatBusinessDate(member.admittedOn, 'short') : '—',
            },
            {
              label: 'Home branch',
              value: branches.get(member.homeBranchId) ?? `Branch ${shortId(member.homeBranchId)}`,
            },
            {
              label: 'Loans they are repaying',
              value:
                running === null ? (
                  'Can’t be read now'
                ) : running === 0 ? (
                  'None'
                ) : (
                  <Link component={NextLink} href={memberLoansPath(memberId)}>
                    {String(running)}
                  </Link>
                ),
            },
          ]}
        />
      </SectionCard>
      {!standing.ok && (
        <Alert severity="warning">
          Whether this member can have a loan can’t be read now. It is checked again when the
          application is sent for review.
        </Alert>
      )}
      {open && (
        <Alert severity="warning">
          This member already has an application:{' '}
          <Link component={NextLink} href={applicationPath(open.id)} underline="always">
            {`application ${open.number}`}
          </Link>
          {` (${statusLabel(open).toLowerCase()}). Write another only if they ask for a second loan.`}
        </Alert>
      )}
      {note && (
        <Alert severity="info" role="note">
          {note}
        </Alert>
      )}
      <NewApplicationForm
        // The form keeps what was typed for one member only.
        key={`${memberId}-${loan?.id ?? ''}-${kind ?? ''}`}
        memberId={memberId}
        options={options}
        change={
          kind !== null && loan
            ? {
                loanId: loan.id,
                kind,
                note: changeNote(kind, loan),
                amount: reschedules(kind)
                  ? convertAmount(toCover(kind, loan), '1', loan.currencyCode)
                  : undefined,
              }
            : undefined
        }
        contextOrganisationId={contextOrganisationId}
      />
    </PageStack>,
    description,
  );
}
