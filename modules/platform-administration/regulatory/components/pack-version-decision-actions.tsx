'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import {
  approvePackVersion,
  rejectPackVersion,
  returnPackVersion,
  submitPackVersion,
  withdrawPackVersion,
} from '../pack-version-actions';
import type { VersionActKind } from '../pack-rules';

interface ActCopy {
  label: string;
  title: (version: number) => string;
  description: string;
  success: string;
}

const COPY: Record<Exclude<VersionActKind, 'edit'>, ActCopy> = {
  submit: {
    label: 'Submit for approval',
    title: (version) => `Submit version ${version} for approval?`,
    description:
      'A second person must approve it before it takes effect. You cannot change it while it waits, unless it is returned.',
    success: 'Version submitted',
  },
  withdraw: {
    label: 'Withdraw',
    title: (version) => `Withdraw version ${version}?`,
    description: 'The draft is cancelled. The reason stays on its record.',
    success: 'Version withdrawn',
  },
  approve: {
    label: 'Approve',
    title: (version) => `Approve version ${version}?`,
    description:
      'The version takes effect on its start date. The version it replaces, if any, ends the day before.',
    success: 'Version approved',
  },
  return: {
    label: 'Return to author',
    title: (version) => `Return version ${version} to its author?`,
    description: 'The author can change it and submit it again. The reason is kept on the record.',
    success: 'Version returned',
  },
  reject: {
    label: 'Reject',
    title: (version) => `Reject version ${version}?`,
    description: 'A rejected version cannot be submitted again. The reason is kept on the record.',
    success: 'Version rejected',
  },
};

interface PackVersionDecisionActionsProps {
  packId: string;
  versionId: string;
  versionNumber: number;
  /** The pack's name, so each dialog says which pack it acts on. */
  packName: string;
  /** The acts open to the caller now (`versionActs`). */
  acts: readonly VersionActKind[];
  /** The edit link's target. */
  editHref: string;
  /** The organisation the page rendered for (I2): sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

const PRIMARY: readonly VersionActKind[] = ['submit', 'approve'];
const SECONDARY: readonly VersionActKind[] = ['edit', 'return'];
const DANGER: readonly VersionActKind[] = ['withdraw', 'reject'];

/** The version record's header actions (docs/ui-patterns.md) and the dialogs they open. */
export function PackVersionDecisionActions({
  packId,
  versionId,
  versionNumber,
  packName,
  acts,
  editHref,
  contextOrganisationId,
}: PackVersionDecisionActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<VersionActKind | null>(null);
  const close = () => {
    setOpen(null);
  };
  const fields = () => (
    <>
      <input type="hidden" name="packId" value={packId} />
      <input type="hidden" name="versionId" value={versionId} />
    </>
  );
  const dialogTitle = (kind: Exclude<VersionActKind, 'edit'>) => COPY[kind].title(versionNumber);
  const subject = `version ${versionNumber} of ${packName}`;

  const items = acts.map((kind): HeaderAction =>
    kind === 'edit'
      ? { id: kind, label: 'Edit', href: editHref }
      : {
          id: kind,
          label: COPY[kind].label,
          danger: DANGER.includes(kind),
          onSelect: () => {
            setOpen(kind);
          },
        },
  );
  const pick = (kinds: readonly string[]) => items.find((item) => kinds.includes(item.id));

  return (
    <>
      <HeaderActions
        subject={`Version ${versionNumber}`}
        primary={pick(PRIMARY)}
        secondary={pick(SECONDARY)}
        more={items.filter((item) => item.danger)}
      />
      <ConfirmDialog
        open={open === 'submit'}
        title={dialogTitle('submit')}
        description={`${COPY.submit.description} It is ${subject}.`}
        confirmLabel={COPY.submit.label}
        tone="primary"
        action={submitPackVersion}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          setOpen(null);
          notify(COPY.submit.success);
        }}
      >
        {fields()}
      </ConfirmDialog>
      <ConfirmDialog
        open={open === 'approve'}
        title={dialogTitle('approve')}
        description={`${COPY.approve.description} It is ${subject}.`}
        confirmLabel={COPY.approve.label}
        tone="primary"
        action={approvePackVersion}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          setOpen(null);
          notify(COPY.approve.success);
        }}
      >
        {fields()}
      </ConfirmDialog>
      <ReasonDialog
        open={open === 'withdraw'}
        title={dialogTitle('withdraw')}
        description={`${COPY.withdraw.description} It is ${subject}.`}
        confirmLabel={COPY.withdraw.label}
        reason="required"
        // The Server Action checks 1 to 500 code points; a UTF-16 maxLength would cut a supplementary character.
        reasonMinLength={null}
        reasonMaxLength={null}
        reasonLabel="Reason for withdrawing"
        tone="error"
        action={withdrawPackVersion}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          setOpen(null);
          notify(COPY.withdraw.success);
        }}
        fields={fields}
      />
      <ReasonDialog
        open={open === 'return'}
        title={dialogTitle('return')}
        description={`${COPY.return.description} It is ${subject}.`}
        confirmLabel={COPY.return.label}
        reason="required"
        reasonMinLength={null}
        reasonMaxLength={null}
        reasonLabel="Reason for returning"
        tone="default"
        action={returnPackVersion}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          setOpen(null);
          notify(COPY.return.success);
        }}
        fields={fields}
      />
      <ReasonDialog
        open={open === 'reject'}
        title={dialogTitle('reject')}
        description={`${COPY.reject.description} It is ${subject}.`}
        confirmLabel={COPY.reject.label}
        reason="required"
        reasonMinLength={null}
        reasonMaxLength={null}
        reasonLabel="Reason for rejecting"
        tone="error"
        action={rejectPackVersion}
        contextOrganisationId={contextOrganisationId}
        onClose={close}
        onSuccess={() => {
          setOpen(null);
          notify(COPY.reject.success);
        }}
        fields={fields}
      />
    </>
  );
}
