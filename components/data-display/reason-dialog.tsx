'use client';

import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { unstable_rethrow } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogContentText from '@mui/material/DialogContentText';
import DialogTitle from '@mui/material/DialogTitle';
import TextField from '@mui/material/TextField';
import type { ActionResult, FormAction } from '@/lib/api/action-result';

type FieldErrors = Partial<Record<string, string>>;

/** The reason field, or `none`: no reason field, for a form whose `fields` are the whole of it and
 * whose route takes no reason (Edit membership, BG-17), so it takes no label or helper text. */
type ReasonField =
  | {
      reason: 'optional' | 'required';
      /** The reason field's label when "Reason" undersells it (e.g. "What needs to change"). Used
       * as given: an optional field's label says "(optional)" itself (e.g. "Remark (optional)"). */
      reasonLabel?: string;
      /** Said under the reason field (its accessible description) until a field error replaces
       * it. */
      reasonHelperText?: string;
    }
  | { reason: 'none'; reasonLabel?: never; reasonHelperText?: never };

/**
 * The reason's length limits, in the units the browser's `minlength`/`maxlength` count (UTF-16).
 * `null` sends no attribute: the caller then checks the reason itself, by code points, as the
 * platform counts them, since a `maxlength` of 500 would cut a supplementary character in half.
 */
interface ReasonLimits {
  /** Default: 3 for a required reason, none otherwise. */
  reasonMinLength?: number | null;
  /** Default: 500. */
  reasonMaxLength?: number | null;
}

type ReasonFormProps = ReasonField &
  ReasonLimits & {
    title: string;
    description: string;
    confirmLabel: string;
    /** A warning shown under the description (e.g. the checks that fail before close of business),
     * as plain text so it can come from a Server Component. */
    notice?: string;
    action: FormAction;
    onClose: () => void;
    onSuccess: () => void;
    /** Extra fields, rendered above the reason field (e.g. the advance date); with `reason: 'none'`,
     * the whole form. */
    fields?: (fieldErrors: Partial<Record<string, string>>) => ReactNode;
    /**
     * The organisation the page rendered for, carried as a hidden input so a Server Action can
     * refuse a stale submit after the user switched organisation in another tab (I2).
     */
    contextOrganisationId?: string;
    /** `error` for a destructive or irreversible action (e.g. Close): colours the confirm button
     * and marks the dialog `role="alertdialog"`, matching ConfirmDialog's own `tone`. */
    tone?: 'default' | 'error';
  };

type ReasonDialogProps = ReasonFormProps & { open: boolean };

const REASON_MAX = 500;
const REASON_MIN_REQUIRED = 3;
const NO_ERRORS: FieldErrors = {};
const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

/**
 * Wraps `ReasonForm` in a `Dialog` that ignores Escape/backdrop while a submit is pending, so a
 * slow request can't be closed out from under itself and lose its idempotency key (D2).
 */
export function ReasonDialog({ open, onClose, ...form }: ReasonDialogProps) {
  const [pending, setPending] = useState(false);
  const descriptionId = useId();
  return (
    <Dialog
      open={open}
      onClose={pending ? undefined : onClose}
      fullWidth
      maxWidth="xs"
      aria-describedby={descriptionId}
      role={form.tone === 'error' ? 'alertdialog' : undefined}
    >
      <ReasonForm
        {...form}
        onClose={onClose}
        onPendingChange={setPending}
        descriptionId={descriptionId}
      />
    </Dialog>
  );
}

/**
 * Mounted once per opening (the dialog unmounts closed content): a fresh idempotency key and a
 * clean result each time. A failed attempt keeps its key, so retrying replays safely (spec §6.4).
 */
function ReasonForm({
  title,
  description,
  confirmLabel,
  notice,
  reason,
  reasonLabel = reason === 'required' ? 'Reason' : 'Reason (optional)',
  reasonHelperText,
  reasonMinLength,
  reasonMaxLength,
  action,
  onClose,
  onSuccess,
  fields,
  contextOrganisationId,
  tone = 'default',
  onPendingChange,
  descriptionId,
}: ReasonFormProps & {
  onPendingChange: (pending: boolean) => void;
  descriptionId: string;
}) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const formRef = useRef<HTMLFormElement | null>(null);
  const submitRef = useRef<HTMLButtonElement>(null);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        const result = await action(previous, formData);
        if (result.ok) onSuccess();
        return result;
      } catch (caught) {
        // A Next.js control-flow error (redirect()/notFound()) must keep propagating rather than
        // being swallowed as a form failure — a Server Action's own redirect() reaches this
        // reducer as a rejection, not a normal return (server-action-reducer.js:241-259).
        unstable_rethrow(caught);
        // Never `caught.message`: a network drop, a proxy's non-RSC 502/504, or a stale
        // deployment's UnrecognizedActionError may carry detail unsafe to show, and retrying an
        // unrecognized-action failure from the same page would otherwise loop forever.
        return {
          ok: false,
          formError: SUBMIT_FAILED,
          fieldErrors: {},
          code: 'network_error',
          requestId: null,
        };
      }
    },
    null,
  );
  // A layout effect, so the parent's Escape and backdrop guard changes in the same commit as
  // `pending`, at the start of a submit and at its end (ConfirmDialog says why).
  useLayoutEffect(() => {
    onPendingChange(pending);
  }, [pending, onPendingChange]);
  const failure = state && !state.ok ? state : null;
  const fieldErrors = failure?.fieldErrors ?? NO_ERRORS;

  // A failed submit can strand focus on the dialog's own container (going disabled blurs the
  // submit button, and MUI's FocusTrap parks it there once nothing else claims it) — recover it
  // onto the field the error names, or the submit button otherwise.
  useEffect(() => {
    if (!failure) return;
    const invalidField = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    (invalidField ?? submitRef.current)?.focus();
  }, [failure]);

  // `<form action={formAction}>` makes React reset every uncontrolled field (reason, and
  // whatever `fields` renders) via requestFormReset on every submit, success or failure
  // (react-dom's startHostTransition calls it before running the action). Dispatching
  // `formAction` ourselves from onSubmit never goes through that DOM-action-prop wiring, so a
  // retry after a failure keeps what the user typed; native constraint validation still runs
  // before `submit` fires.
  const handleSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    formRef.current = event.currentTarget;
    const formData = new FormData(event.currentTarget);
    startTransition(() => {
      formAction(formData);
    });
  };

  return (
    <Box component="form" onSubmit={handleSubmit}>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 3 }}>
        <DialogContentText id={descriptionId}>{description}</DialogContentText>
        {notice && <Alert severity="warning">{notice}</Alert>}
        {/* Hidden while a retry is pending (as ConfirmDialog), so a stale failure never sits on
            screen beside the success that follows it. */}
        {failure && !pending && (
          <Alert severity="error">
            {failure.formError}
            {failure.requestId && ` Reference: ${failure.requestId}`}
          </Alert>
        )}
        <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
        {contextOrganisationId && (
          <input type="hidden" name="contextOrganisationId" value={contextOrganisationId} />
        )}
        {fields?.(fieldErrors)}
        {reason !== 'none' && (
          <TextField
            name="reason"
            label={reasonLabel}
            required={reason === 'required'}
            multiline
            minRows={2}
            error={Boolean(fieldErrors.reason)}
            helperText={fieldErrors.reason ?? reasonHelperText}
            slotProps={{
              htmlInput: {
                maxLength:
                  (reasonMaxLength === undefined ? REASON_MAX : reasonMaxLength) ?? undefined,
                minLength:
                  (reasonMinLength === undefined
                    ? reason === 'required'
                      ? REASON_MIN_REQUIRED
                      : undefined
                    : reasonMinLength) ?? undefined,
              },
            }}
          />
        )}
      </DialogContent>
      <DialogActions disableSpacing sx={{ flexWrap: 'wrap' }}>
        <Button
          variant="outlined"
          onClick={onClose}
          disabled={pending}
          sx={{ whiteSpace: 'nowrap' }}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          variant="contained"
          color={tone === 'error' ? 'error' : 'primary'}
          loading={pending}
          ref={submitRef}
          sx={{ whiteSpace: 'nowrap' }}
        >
          {confirmLabel}
        </Button>
      </DialogActions>
    </Box>
  );
}
