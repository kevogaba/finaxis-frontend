import type { ReactNode } from 'react';
import SwapHorizOutlined from '@mui/icons-material/SwapHorizOutlined';
import Link from '@mui/material/Link';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList, type DescriptionItem } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import { formatInstant } from '@/lib/format';
import { shareAccountPath } from '../../accounts/share-account-rules';
import type { ShareRequest } from '../request-contract';
import type { RequestActs } from '../request-rules';
import { ShareRequestActions } from './share-request-actions';

export function AccountLink({ id, number }: { id: string; number: string }) {
  return (
    <Link component={NextLink} href={shareAccountPath(id)}>
      {number}
    </Link>
  );
}

interface ShareRequestRecordProps {
  kind: 'transfer' | 'reversal' | 'offset';
  request: ShareRequest;
  title: string;
  subtitle: string;
  back: { href: string; label: string };
  decision: RequestActs;
  /** What approving does, in the dialog. */
  effect: string;
  /** The loan an offset pays. */
  loanId?: string;
  /** What is asked, before why and by whom. */
  items: DescriptionItem[];
  /** Under what is asked. */
  children?: ReactNode;
  person: (id: string) => string;
  timeZone: string;
  contextOrganisationId: string;
}

/** One request: what is asked, why, and what was decided. */
export function ShareRequestRecord({
  kind,
  request,
  title,
  subtitle,
  back,
  decision,
  effect,
  loanId,
  items,
  children,
  person,
  timeZone,
  contextOrganisationId,
}: ShareRequestRecordProps) {
  const at = (iso: string) => {
    const { date, time } = formatInstant(iso, timeZone);
    return `${date} · ${time}`;
  };
  const { decidedBy, decidedAt, decisionReason } = request;
  return (
    <>
      <RecordHero
        back={back}
        avatar={{ kind: 'icon', icon: <SwapHorizOutlined /> }}
        eyebrow="Shares · Request"
        title={title}
        subtitle={subtitle}
        status={<StatusChip value={request.status} />}
        actions={
          decision.acts.length > 0 && (
            <ShareRequestActions
              kind={kind}
              requestId={request.id}
              acts={decision.acts}
              effect={effect}
              loanId={loanId}
              contextOrganisationId={contextOrganisationId}
            />
          )
        }
        note={decision.note}
      />
      <PageStack>
        <SectionCard title="What is asked">
          <DescriptionList items={[...items, { label: 'Why', value: request.reason }]} />
        </SectionCard>
        {children}
        <SectionCard title="Details" description="Who asked for it, and who decided.">
          <DescriptionList
            items={[
              { label: 'Asked by', value: person(request.askedBy) },
              { label: `Asked (${timeZone})`, value: at(request.askedAt) },
              ...(decidedBy !== null && decidedAt !== null
                ? [
                    {
                      label: request.status === 'WITHDRAWN' ? 'Withdrawn by' : 'Decided by',
                      value: request.selfApproved
                        ? `${person(decidedBy)}, who also asked for it`
                        : person(decidedBy),
                    },
                    {
                      label: `${request.status === 'WITHDRAWN' ? 'Withdrawn' : 'Decided'} (${timeZone})`,
                      value: at(decidedAt),
                    },
                  ]
                : []),
              ...(decisionReason === null
                ? []
                : [{ label: 'Reason for the decision', value: decisionReason }]),
              {
                label: 'Request ID',
                value: <CopyIdButton value={request.id} label="Request ID" />,
              },
            ]}
          />
        </SectionCard>
      </PageStack>
    </>
  );
}
