'use client';

import { useId, useState } from 'react';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import Alert from '@mui/material/Alert';
import { ConfirmDialog } from '@/components/data-display/confirm-dialog';
import { HeaderActions, type HeaderAction } from '@/components/data-display/header-actions';
import { ProblemList } from '@/components/data-display/problem-list';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import type { ActionResult } from '@/lib/api/action-result';
import { closeProblemMessage } from '../close-problems';
import { closeRequestDecisionAction, periodTransitionAction } from '../fiscal-actions';
import type { PeriodAction, RequestDecision } from '../fiscal-rules';

interface PeriodActionsProps {
  periodId: string;
  /** Named by each dialog's title. */
  periodName: string;
  /** What the period lets the holder do now (`availablePeriodActions`). */
  actions: readonly PeriodAction[];
  /** The pending close request and what the caller may decide on it. */
  request?: { id: string; decisions: readonly RequestDecision[] } | null;
  /** The period's reports: always in the menu. */
  links?: readonly HeaderAction[];
  /** The fiscal year this period's close also closes, or `null` for an ordinary period. */
  closesYear?: string | null;
  /** The code of everything that would refuse the close as the books stand; `null` when unread. */
  closeProblems?: readonly string[] | null;
  /** The organisation the page rendered for (sent with each submit). */
  contextOrganisationId?: string;
}

interface ActionCopy {
  label: string;
  title: string;
  description: string;
  success: string;
  tone: 'primary' | 'error';
}

const DESTRUCTIVE: readonly PeriodAction[] = ['lock'];

const CLOSES_YEAR =
  'This is the last period, so closing it closes the year. Income and expense balances move to retained earnings in closing journals, which can never be reversed.';

function copyFor(action: PeriodAction, name: string, closesYear: string | null = null): ActionCopy {
  const tone = DESTRUCTIVE.includes(action) ? 'error' : 'primary';
  switch (action) {
    case 'open':
      return {
        label: 'Open period',
        title: `Open ${name}?`,
        description: 'Postings dated in this period become possible.',
        success: 'Period opened',
        tone,
      };
    case 'close':
      return {
        label: 'Close period',
        title: closesYear === null ? `Close ${name}?` : `Close ${name} and ${closesYear}?`,
        description:
          closesYear === null
            ? 'Posting into this period stops. A different person can reopen it.'
            : CLOSES_YEAR,
        success: closesYear === null ? 'Period closed' : 'Period and fiscal year closed',
        tone,
      };
    case 'requestClose':
      return {
        label: 'Request close',
        title:
          closesYear === null ? `Ask to close ${name}?` : `Ask to close ${name} and ${closesYear}?`,
        description:
          closesYear === null
            ? 'A different person approves or rejects the request.'
            : `${CLOSES_YEAR} A different person approves or rejects the request.`,
        success: 'Close requested',
        tone,
      };
    case 'reopen':
      return {
        label: 'Reopen period',
        title: `Reopen ${name}?`,
        description:
          closesYear === null
            ? 'Posting into this period becomes possible again.'
            : 'Posting into this period becomes possible again. The closing journals stay, and closing again posts only the difference.',
        success: 'Period reopened',
        tone,
      };
    case 'lock':
      return {
        label: 'Lock period',
        title: `Lock ${name} for good?`,
        description: 'A locked period can never be reopened.',
        success: 'Period locked',
        tone,
      };
  }
}

interface DecisionCopy {
  label: string;
  title: string;
  description: string;
  success: string;
}

function decisionCopyFor(
  decision: RequestDecision,
  name: string,
  closesYear: string | null = null,
): DecisionCopy {
  switch (decision) {
    case 'approve':
      return {
        label: 'Approve and close',
        title:
          closesYear === null
            ? `Approve and close ${name}?`
            : `Approve and close ${name} and ${closesYear}?`,
        description:
          closesYear === null
            ? 'The period closes now.'
            : 'The period and the year close now. Income and expense balances move to retained earnings in closing journals, which can never be reversed.',
        success:
          closesYear === null
            ? 'Request approved: the period is closed'
            : 'Request approved: the fiscal year is closed',
      };
    case 'reject':
      return {
        label: 'Reject',
        title: `Reject the close request for ${name}?`,
        description: 'The period stays open, and its author can ask again.',
        success: 'Request rejected',
      };
    case 'withdraw':
      return {
        label: 'Withdraw request',
        title: `Withdraw the close request for ${name}?`,
        description: 'The period stays open.',
        success: 'Request withdrawn',
      };
  }
}

/** The close-before-end checkbox a close or a close request carries (`closeBeforePeriodEnd`). */
function CloseBeforeEndField({ message }: { message: string | undefined }) {
  const helperId = useId();
  return (
    <FormControl error={Boolean(message)}>
      <FormControlLabel
        label="Close before the period ends"
        control={
          <Checkbox
            name="closeBeforePeriodEnd"
            slotProps={{
              input: {
                'aria-invalid': message ? true : undefined,
                'aria-describedby': message ? helperId : undefined,
              },
            }}
          />
        }
      />
      {message && <FormHelperText id={helperId}>{message}</FormHelperText>}
    </FormControl>
  );
}

const STANDING: Record<'close' | 'requestClose' | 'approve', string> = {
  close: 'Closing now would be refused.',
  requestClose:
    'You can send the request now, but the period closes only when these are put right.',
  approve: 'Approving now would be refused.',
};

/** What would refuse the close as the page was read. It stops nobody: the platform judges again. */
function CloseProblems({
  act,
  codes,
  closesYear,
}: {
  act: 'close' | 'requestClose' | 'approve';
  codes: readonly string[] | null;
  closesYear: boolean;
}) {
  if (codes === null) {
    return (
      <Alert severity="info" role="note">
        What stands in the way of the close couldn&apos;t be checked just now. The close itself
        checks it again.
      </Alert>
    );
  }
  if (codes.length === 0) return null;
  const reader = act === 'approve' ? 'approve' : 'ask';
  return (
    <Alert severity="warning" role="note">
      {STANDING[act]}
      <ProblemList messages={codes.map((code) => closeProblemMessage(code, reader, closesYear))} />
    </Alert>
  );
}

/** The next step, its counterpart, and the rest: the first of each that is open goes to a button. */
const PRIMARY: readonly PeriodAction[] = ['open', 'close'];
const SECONDARY: readonly PeriodAction[] = ['requestClose', 'reopen'];

/**
 * The period record's header actions (docs/ui-patterns.md). Each confirms in a dialog that mints
 * its own idempotency key and keeps the typed reason after a failure. Their Server Actions are
 * bound here, so no function crosses from a Server Component.
 */
export function PeriodActions({
  periodId,
  periodName,
  actions,
  request = null,
  links = [],
  closesYear = null,
  closeProblems = [],
  contextOrganisationId,
}: PeriodActionsProps) {
  const notify = useToast();
  const [open, setOpen] = useState<PeriodAction | RequestDecision | null>(null);

  const item = (id: PeriodAction | RequestDecision, label: string, danger = false) => ({
    id,
    label,
    danger,
    onSelect: () => {
      setOpen(id);
    },
  });
  const decisions = (request?.decisions ?? []).map((id) =>
    item(id, decisionCopyFor(id, periodName).label),
  );
  const steps = actions.map((id) =>
    item(id, copyFor(id, periodName).label, DESTRUCTIVE.includes(id)),
  );
  const pick = (ids: readonly string[], from: readonly HeaderAction[]) =>
    from.find((action) => ids.includes(action.id)) ?? null;
  const primary = pick(['approve'], decisions) ?? pick(PRIMARY, steps);
  const requestClose = pick(['requestClose'], steps);
  // With no Close of your own, asking for one is the next step.
  const lead = primary ?? requestClose;
  const secondary =
    pick(['reject', 'withdraw'], decisions) ??
    pick(
      SECONDARY,
      steps.filter((action) => action !== lead),
    );

  return (
    <>
      <HeaderActions
        subject={periodName}
        primary={lead}
        secondary={secondary}
        more={[
          ...links,
          ...[...decisions, ...steps].filter((action) => action !== lead && action !== secondary),
        ]}
      />
      {request?.decisions.map((decision) => {
        const copy = decisionCopyFor(decision, periodName, closesYear);
        const shared = {
          open: open === decision,
          title: copy.title,
          description: copy.description,
          confirmLabel: copy.label,
          action: (previous: ActionResult | null, formData: FormData) =>
            closeRequestDecisionAction(request.id, decision, previous, formData),
          onClose: () => {
            setOpen(null);
          },
          onSuccess: () => {
            setOpen(null);
            notify(copy.success);
          },
          contextOrganisationId,
        };
        return decision === 'reject' ? (
          <ReasonDialog key={decision} {...shared} reason="required" />
        ) : (
          <ConfirmDialog key={decision} {...shared}>
            {decision === 'approve' && (
              <CloseProblems act="approve" codes={closeProblems} closesYear={closesYear !== null} />
            )}
          </ConfirmDialog>
        );
      })}
      {actions.map((action) => {
        const copy = copyFor(action, periodName, closesYear);
        const bound = (previous: ActionResult | null, formData: FormData) =>
          periodTransitionAction(periodId, action, previous, formData);
        const onSuccess = () => {
          setOpen(null);
          notify(copy.success);
        };
        const onClose = () => {
          setOpen(null);
        };
        if (action === 'open') {
          return (
            <ConfirmDialog
              key={action}
              open={open === action}
              title={copy.title}
              description={copy.description}
              confirmLabel={copy.label}
              tone={copy.tone}
              action={bound}
              onClose={onClose}
              onSuccess={onSuccess}
              contextOrganisationId={contextOrganisationId}
            />
          );
        }
        // The platform ignores an early close on a year's last period, so it isn't offered there.
        const closing = action === 'close' || action === 'requestClose' ? action : null;
        return (
          <ReasonDialog
            key={action}
            open={open === action}
            title={copy.title}
            description={copy.description}
            confirmLabel={copy.label}
            reason="required"
            action={bound}
            tone={copy.tone === 'error' ? 'error' : 'default'}
            fields={
              closing === null
                ? undefined
                : (fieldErrors) => (
                    <>
                      <CloseProblems
                        act={closing}
                        codes={closeProblems}
                        closesYear={closesYear !== null}
                      />
                      {closesYear === null && (
                        <CloseBeforeEndField message={fieldErrors.closeBeforePeriodEnd} />
                      )}
                    </>
                  )
            }
            onClose={onClose}
            onSuccess={onSuccess}
            contextOrganisationId={contextOrganisationId}
          />
        );
      })}
    </>
  );
}
