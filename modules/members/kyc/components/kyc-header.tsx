'use client';

import { useState, type ReactNode } from 'react';
import { usePathname } from 'next/navigation';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { FormAction } from '@/lib/api/action-result';
import { useStatusAsk } from '../../status/components/status-ask-dialog';
import type { StatusKind } from '../../status/status-query';
import { approveReview, returnReview, submitReview, withdrawReview } from '../kyc-actions';
import { kycReviewsHref } from '../kyc-query';
import type { KycAct } from '../kyc-rules';

interface ActDialog {
  label: string;
  title: string;
  description: string;
  reasonLabel?: string;
  danger?: boolean;
  done: string;
  action: FormAction;
}

const DIALOGS: Readonly<Record<KycAct, ActDialog>> = {
  submit: {
    label: 'Submit review',
    title: 'Submit this review?',
    description:
      'You confirm that what is recorded about this member is still right, their numbers and documents included. Propose a change first if something is not. Somebody else then approves the review.',
    done: 'Review submitted for approval',
    action: submitReview,
  },
  withdraw: {
    label: 'Withdraw review',
    title: 'Withdraw this review?',
    description: 'It is due again, and can be submitted again once it is right.',
    danger: true,
    done: 'Review withdrawn',
    action: withdrawReview,
  },
  approve: {
    label: 'Approve review',
    title: 'Approve this review?',
    description:
      'You confirm that what is recorded about this member is still right. The review is done, and the next one gets its date.',
    done: 'Review approved',
    action: approveReview,
  },
  return: {
    label: 'Return review',
    title: 'Return this review?',
    description: 'It is due again. Whoever does it next sees what you write here.',
    reasonLabel: 'What has to be corrected',
    done: 'Review returned',
    action: returnReview,
  },
};

const ACTS = Object.keys(DIALOGS) as KycAct[];

interface KycHeaderProps {
  review: { id: string; rowVersion: number };
  member: { id: string; rowVersion: number; displayName: string };
  acts: readonly KycAct[];
  /** What else a member's record leads to. */
  links?: readonly HeaderAction[];
  /** The status change this person could ask for: it is on every tab. */
  statusAsk?: StatusKind | null;
  contextOrganisationId?: string;
  /** The record's own actions, for every other tab. */
  children?: ReactNode;
}

/** The record's header actions on its KYC reviews tab: what can be done to the open review. */
export function KycHeader({
  review,
  member,
  acts,
  links = [],
  statusAsk = null,
  contextOrganisationId,
  children,
}: KycHeaderProps) {
  const here = usePathname() === kycReviewsHref(member.id);
  const notify = useToast();
  const [open, setOpen] = useState<KycAct | null>(null);
  const status = useStatusAsk(statusAsk, member, contextOrganisationId);
  if (!here) return children;
  const close = () => {
    setOpen(null);
  };
  const button = (act: KycAct) =>
    acts.includes(act)
      ? {
          id: act,
          label: DIALOGS[act].label,
          onSelect: () => {
            setOpen(act);
          },
        }
      : undefined;
  const sendBack = button('return');
  const withdraw = button('withdraw');
  return (
    <>
      <HeaderActions
        subject={member.displayName}
        primary={button('submit') ?? button('approve')}
        secondary={sendBack ?? withdraw}
        more={[...(sendBack && withdraw ? [withdraw] : []), ...links, ...status.actions]}
      />
      {status.dialog}
      {ACTS.map((act) => {
        const { label, title, description, reasonLabel, danger, done, action } = DIALOGS[act];
        return (
          <ReasonDialog
            key={act}
            open={open === act}
            tone={danger ? 'error' : undefined}
            title={title}
            description={description}
            confirmLabel={label}
            {...(reasonLabel ? { reason: 'required', reasonLabel } : { reason: 'none' })}
            action={action}
            contextOrganisationId={contextOrganisationId}
            fields={() => (
              <>
                <input type="hidden" name="memberId" value={member.id} />
                <input type="hidden" name="reviewId" value={review.id} />
                <input type="hidden" name="rowVersion" value={review.rowVersion} />
              </>
            )}
            onClose={close}
            onSuccess={() => {
              close();
              notify(done);
            }}
          />
        );
      })}
    </>
  );
}
