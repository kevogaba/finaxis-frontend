'use client';

import {
  startTransition,
  useActionState,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import { unstable_rethrow } from 'next/navigation';
import type { FieldValues, Path, UseFormReturn } from 'react-hook-form';
import type { ActionResult, FormAction } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';

const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

/** The draft a section belongs to, at the version its page was opened on. */
export interface DraftRef {
  memberId: string;
  rowVersion: number;
  /** Set for a member already admitted: what is saved is proposed, and a second person approves it. */
  proposes?: boolean;
}

interface DraftFormOptions<V extends FieldValues> {
  action: FormAction;
  /** Every field by its own label, in the order they are shown. */
  labels: Partial<Record<Path<V>, string>>;
  draft?: DraftRef;
  /** What else the action needs, beside the values. */
  sent?: Readonly<Record<string, string>>;
  /** The organisation the page rendered for: sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/**
 * What an application's forms share: one idempotency key per mount, so a retry after a failure
 * replays; the values sent as one JSON field; and a refusal taken to its field, or the focus to
 * the message when it names none, which a long form can have off the screen. A page shows a part of
 * what it sends, so a problem in the rest is said too: Save never just does nothing.
 */
export function useDraftForm<V extends FieldValues>(
  form: UseFormReturn<V>,
  { action, labels, draft, sent = {}, contextOrganisationId }: DraftFormOptions<V>,
) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  /** What the page shows now: a field can come with a choice made on it. */
  const fields = Object.keys(labels) as Path<V>[];
  const submitRef = useRef<HTMLButtonElement>(null);
  const alertRef = useRef<HTMLDivElement>(null);
  const { setError, setFocus, getFieldState, formState, handleSubmit } = form;
  /** Counts the saves stopped by something this page doesn't show; 0 when the last one wasn't. */
  const [blocked, setBlocked] = useState(0);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await action(previous, formData);
      } catch (caught) {
        // The success path is a redirect(), which must keep propagating (AGENTS.md, I1).
        unstable_rethrow(caught);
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
  const failure = state && !state.ok ? state : null;

  const showRefusal = useEffectEvent((fieldErrors: Partial<Record<string, string>>) => {
    applyFieldErrors(setError, fieldErrors, fields);
    if (!fields.some((name) => fieldErrors[name] !== undefined)) alertRef.current?.focus();
  });
  useEffect(() => {
    if (failure) showRefusal(failure.fieldErrors);
  }, [failure]);

  useEffect(() => {
    if (blocked) alertRef.current?.focus();
  }, [blocked]);

  const highlighted = fields.flatMap((name) => {
    const { error } = getFieldState(name, formState);
    // A server refusal has its own alert.
    return error && error.type !== 'server' ? [labels[name] ?? name] : [];
  });

  /** Whether a date on the page is typed halfway, which the browser reports as none: saved, it would
   * clear the stored one. Its field then says so. */
  const refuseHalfTyped = (element: HTMLFormElement | null | undefined): boolean => {
    const halfTyped = Array.from(
      element?.querySelectorAll<HTMLInputElement>('input[type="date"]') ?? [],
    ).filter(({ validity }) => validity.badInput);
    for (const { name } of halfTyped) {
      setError(name as Path<V>, {
        type: 'incomplete',
        message: 'Enter the whole date, or clear it.',
      });
    }
    if (halfTyped[0]) setFocus(halfTyped[0].name as Path<V>);
    return halfTyped.length > 0;
  };

  const submit = (values: V) => {
    setBlocked(0);
    if (refuseHalfTyped(submitRef.current?.form)) return;
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    formData.set('values', JSON.stringify(values));
    if (draft) {
      formData.set('memberId', draft.memberId);
      formData.set('rowVersion', String(draft.rowVersion));
      if (draft.proposes) formData.set('proposes', '1');
    }
    for (const [name, value] of Object.entries(sent)) formData.set(name, value);
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

  const save = () => {
    void handleSubmit(submit, () => {
      const shown = fields.some((name) => getFieldState(name).invalid);
      setBlocked((count) => (shown ? 0 : count + 1));
    })();
  };

  return {
    alertRef,
    blocked: blocked > 0,
    failure,
    highlighted,
    pending,
    proposes: draft?.proposes === true,
    refuseHalfTyped,
    save,
    submitRef,
  };
}

export type DraftFormState = ReturnType<typeof useDraftForm>;
