'use client';

import { useState } from 'react';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { FormAction } from '@/lib/api/action-result';
import {
  admitApplication,
  approveApplication,
  completeChecks,
  rejectApplication,
  returnApplication,
  submitApplication,
  withdrawApplication,
} from '../act-actions';
import { useStatusAsk } from '../../status/components/status-ask-dialog';
import type { StatusKind } from '../../status/status-query';
import type { ApplicationAct } from '../acts';

interface ActDialog {
  /** Of the button in the header, and of the one that does it. */
  label: string;
  /** The filled button of the header, the outlined one, or the menu. */
  place: 'primary' | 'secondary' | 'more';
  danger?: boolean;
  title: string;
  description: string;
  reasonLabel?: string;
  done: string;
  action: FormAction;
}

const DIALOGS: Readonly<Record<ApplicationAct, ActDialog>> = {
  submit: {
    label: 'Submit application',
    place: 'primary',
    title: 'Submit this application?',
    description:
      "Somebody else checks it, and it can't be changed while they do. If something is wrong, they send it back to you.",
    done: 'Application submitted for checking',
    action: submitApplication,
  },
  'complete-checks': {
    label: 'Complete checks',
    place: 'primary',
    title: 'Complete the identity checks?',
    description:
      'Every number that a document proves is verified. The application then waits for somebody to decide on it.',
    done: 'Checks completed',
    action: completeChecks,
  },
  approve: {
    label: 'Approve',
    place: 'primary',
    title: 'Approve this application?',
    description:
      'The applicant can then be admitted. They are not a member yet, and have no member number until they are.',
    done: 'Application approved',
    action: approveApplication,
  },
  admit: {
    label: 'Admit as a member',
    place: 'primary',
    title: 'Admit this applicant?',
    description: 'They become a member on the business date and get their member number.',
    done: 'Admitted as a member',
    action: admitApplication,
  },
  reject: {
    label: 'Reject',
    place: 'secondary',
    danger: true,
    title: 'Reject this application?',
    description:
      "Use this when the applicant can't join. It can't be opened again. If something only needs correcting, send it back instead.",
    reasonLabel: 'Reason',
    done: 'Application rejected',
    action: rejectApplication,
  },
  return: {
    label: 'Send back to be corrected',
    place: 'more',
    title: 'Send this application back?',
    description:
      'Who started it can then change it and submit it again. Its identity numbers are checked again after that.',
    reasonLabel: 'What has to be corrected',
    done: 'Application sent back',
    action: returnApplication,
  },
  withdraw: {
    label: 'Withdraw application',
    place: 'more',
    danger: true,
    title: 'Withdraw this application?',
    description:
      "Use this when the applicant no longer wants to join. It can't be opened again: if they come back, start a new one.",
    reasonLabel: 'Reason',
    done: 'Application withdrawn',
    action: withdrawApplication,
  },
};

/** Every dialog stays mounted, so that one closes well when its act takes itself off the header. */
const ACTS = Object.keys(DIALOGS) as ApplicationAct[];

interface MemberActionsBarProps {
  member: { id: string; rowVersion: number; displayName: string };
  acts: readonly ApplicationAct[];
  /** Where the work goes on: a draft's next section, or the numbers to check. */
  next?: { id: string; label: string; href: string };
  dataRequestHref?: string;
  /** The status change this person could ask for. */
  statusAsk?: StatusKind | null;
  /** What an admission posts, and what to look at before it. */
  admission?: { fee: string; warning: string | null };
  contextOrganisationId?: string;
}

/** The member record's header actions and their dialogs. */
export function MemberActionsBar({
  member,
  acts,
  next,
  dataRequestHref,
  statusAsk = null,
  admission,
  contextOrganisationId,
}: MemberActionsBarProps) {
  const notify = useToast();
  const [open, setOpen] = useState<ApplicationAct | null>(null);
  const status = useStatusAsk(statusAsk, member, contextOrganisationId);
  const close = () => {
    setOpen(null);
  };
  const at = (place: ActDialog['place']) =>
    acts
      .filter((act) => DIALOGS[act].place === place)
      .map((act) => ({
        id: act,
        label: DIALOGS[act].label,
        danger: place === 'more' && DIALOGS[act].danger,
        onSelect: () => {
          setOpen(act);
        },
      }));
  return (
    <>
      <HeaderActions
        subject={member.displayName}
        primary={at('primary')[0] ?? next}
        secondary={at('secondary')[0]}
        more={[
          ...(dataRequestHref
            ? [{ id: 'data-request', label: 'Record a data request', href: dataRequestHref }]
            : []),
          ...status.actions,
          ...at('more'),
        ]}
      />
      {status.dialog}
      {ACTS.map((act) => {
        const { label, danger, title, description, reasonLabel, done, action } = DIALOGS[act];
        return (
          <ReasonDialog
            key={act}
            open={open === act}
            tone={danger ? 'error' : undefined}
            title={title}
            description={
              act === 'admit' && admission ? `${description} ${admission.fee}` : description
            }
            notice={act === 'admit' ? (admission?.warning ?? undefined) : undefined}
            confirmLabel={label}
            {...(reasonLabel ? { reason: 'required', reasonLabel } : { reason: 'none' })}
            action={action}
            contextOrganisationId={contextOrganisationId}
            fields={() => (
              <>
                <input type="hidden" name="memberId" value={member.id} />
                <input type="hidden" name="rowVersion" value={member.rowVersion} />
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
