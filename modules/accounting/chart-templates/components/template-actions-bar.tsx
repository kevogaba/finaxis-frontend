'use client';

import { useState } from 'react';
import Alert from '@mui/material/Alert';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions } from '@/components/data-display/header-actions';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import { decideAdoptionAction, requestTemplateAction } from '../template-actions';
import type { AdoptionAction } from '../template-rules';

/** An approved account with no fiscal year stops the business date from advancing. */
const CALENDAR_FIRST =
  "Set up the fiscal calendar first. Once the chart has accounts, the business date can't advance without it.";

interface RequestTemplateButtonProps {
  templateId: string;
  /** The template's name and version. */
  subject: string;
  languageCode: string;
  languageLabel: string;
  accountCount: number;
  contextOrganisationId?: string;
}

/** The template's header action: asks for the chart in the language the page shows. */
export function RequestTemplateButton({
  templateId,
  subject,
  languageCode,
  languageLabel,
  accountCount,
  contextOrganisationId,
}: RequestTemplateButtonProps) {
  const [open, setOpen] = useState(false);
  const close = () => {
    setOpen(false);
  };
  return (
    <>
      <HeaderActions
        subject={subject}
        primary={{
          id: 'request',
          label: 'Request this chart',
          onSelect: () => {
            setOpen(true);
          },
        }}
      />
      <ConfirmDialog
        open={open}
        title={`Request ${subject}?`}
        description={`Someone else must approve it. The approval creates ${accountCount} accounts, named in ${languageLabel}. An institution can adopt a template only once, before it has any account.`}
        confirmLabel="Send request"
        action={(previous: ActionResult | null, formData: FormData) =>
          requestTemplateAction(templateId, languageCode, previous, formData)
        }
        onClose={close}
        onSuccess={close}
        contextOrganisationId={contextOrganisationId}
      >
        <Alert severity="warning" sx={{ mt: 3 }}>
          {CALENDAR_FIRST}
        </Alert>
      </ConfirmDialog>
    </>
  );
}

interface AdoptionActionsProps {
  adoptionId: string;
  subject: string;
  /** What the reader may do now (`adoptionNextSteps`). */
  actions: readonly AdoptionAction[];
  /** How many accounts an approval creates. */
  accountCount: number;
  languageLabel: string;
  contextOrganisationId?: string;
}

const LABELS: Readonly<Record<AdoptionAction, string>> = {
  approve: 'Approve',
  reject: 'Reject',
  withdraw: 'Withdraw',
};
const DONE: Readonly<Record<AdoptionAction, string>> = {
  approve: 'Chart of accounts created',
  reject: 'Request rejected',
  withdraw: 'Request withdrawn',
};

/** The request's header actions. Each dialog mints its own idempotency key. */
export function AdoptionActions({
  adoptionId,
  subject,
  actions,
  accountCount,
  languageLabel,
  contextOrganisationId,
}: AdoptionActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<AdoptionAction | null>(null);
  const button = (action: AdoptionAction) =>
    actions.includes(action)
      ? {
          id: action,
          label: LABELS[action],
          danger: action === 'reject',
          onSelect: () => {
            setOpen(action);
          },
        }
      : null;
  const shared = (action: AdoptionAction) => ({
    open: open === action,
    confirmLabel: LABELS[action],
    action: (previous: ActionResult | null, formData: FormData) =>
      decideAdoptionAction(adoptionId, action, previous, formData),
    onClose: () => {
      setOpen(null);
    },
    onSuccess: () => {
      setOpen(null);
      notify(DONE[action]);
    },
    contextOrganisationId,
  });

  return (
    <>
      <HeaderActions
        subject={subject}
        primary={button('approve')}
        secondary={button('reject') ?? button('withdraw')}
      />
      {actions.includes('approve') && (
        <ConfirmDialog
          {...shared('approve')}
          title={`Approve ${subject}?`}
          description={`This creates ${accountCount} accounts, named in ${languageLabel}, and makes them active at once. It can take several seconds. It can't be undone or repeated: after this, accounts are changed one at a time.`}
        >
          <Alert severity="warning" sx={{ mt: 3 }}>
            {CALENDAR_FIRST}
          </Alert>
        </ConfirmDialog>
      )}
      {actions.includes('reject') && (
        <ReasonDialog
          {...shared('reject')}
          title={`Reject ${subject}?`}
          description="Nothing is created. A template can be requested again afterwards. The requester will see your reason."
          reason="required"
          tone="error"
        />
      )}
      {actions.includes('withdraw') && (
        <ConfirmDialog
          {...shared('withdraw')}
          title={`Withdraw your request for ${subject}?`}
          description="Nothing is created. A template can be requested again afterwards."
        />
      )}
    </>
  );
}
