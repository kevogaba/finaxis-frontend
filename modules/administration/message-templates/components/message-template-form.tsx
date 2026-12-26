'use client';

import { startTransition, useActionState, useEffect, useRef, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useController, useForm } from 'react-hook-form';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { placeholderMeaning } from '../message-catalogue';
import { saveDefaultTemplate, saveMessageTemplate } from '../message-template-actions';
import {
  bodyLength,
  bodyLimit,
  messageFormSchema,
  type MessageFormValues,
} from '../message-template-form-rules';
import { messageHref, type MessageRef, type MessageSet } from '../message-template-query';

const LABELS = { subject: 'Subject', body: 'Message' } as const;
const FIELDS = ['subject', 'body'] as const;

const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

const SAVE = { own: saveMessageTemplate, defaults: saveDefaultTemplate } as const;

interface MessageTemplateFormProps {
  set?: MessageSet;
  message: MessageRef;
  defaults: MessageFormValues;
  /** The version of the wording the page read, or `null` when the institution has none. */
  ownVersion: number | null;
  /** What the message's texts may hold, and what its body can't leave out, as the platform says. */
  placeholders: readonly string[];
  requiredPlaceholders: readonly string[];
  /** The organisation the page rendered for: sent so a stale submit is refused. */
  contextOrganisationId?: string;
}

/** One message's wording: the institution's, or the platform's default. One idempotency key per mount, so a retry after a
 * failure replays. A success opens the message. */
export function MessageTemplateForm({
  set = 'own',
  message,
  defaults,
  ownVersion,
  placeholders,
  requiredPlaceholders,
  contextOrganisationId,
}: MessageTemplateFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<MessageFormValues>({
    resolver: zodResolver(
      messageFormSchema({ channel: message.channel, placeholders, requiredPlaceholders }),
    ),
    defaultValues: defaults,
  });
  useUnsavedForm(control);
  const { field: subject } = useController({ control, name: 'subject' });
  const { field: body } = useController({ control, name: 'body' });
  const { field: active } = useController({ control, name: 'active' });
  const alertRef = useRef<HTMLDivElement>(null);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await SAVE[set](previous, formData);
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

  // A failed submit's field error takes focus; a failure that names no field takes it to the message.
  useEffect(() => {
    if (!failure) return;
    applyFieldErrors(setError, failure.fieldErrors, FIELDS);
    if (!FIELDS.some((name) => failure.fieldErrors[name] !== undefined)) {
      alertRef.current?.focus();
    }
  }, [failure, setError]);

  const onValid = (values: MessageFormValues) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    formData.set('eventCode', message.eventCode);
    formData.set('channel', message.channel);
    formData.set('language', message.language);
    formData.set('ownVersion', String(ownVersion ?? ''));
    formData.set('subject', values.subject);
    formData.set('body', values.body);
    formData.set('active', String(values.active));
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

  // A server refusal has its own alert.
  const highlighted = FIELDS.filter((name) => errors[name] && errors[name].type !== 'server');
  const limit = bodyLimit(message.channel);
  const count = `${bodyLength(body.value, message.channel).toLocaleString('en')} of ${limit.toLocaleString('en')} characters, counting placeholders as they are written.`;

  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event) => {
        void handleSubmit(onValid)(event);
      }}
      sx={{ p: 4.5, maxWidth: 640, display: 'grid', gap: 4 }}
    >
      {failure && !pending && (
        <Alert ref={alertRef} severity="error" tabIndex={-1}>
          {failure.formError}
          {failure.code === 'notification.template_stale' && (
            <>
              {' '}
              <NextLink href={`${messageHref(message, set)}/edit`} dropsChanges>
                Reload without saving
              </NextLink>
            </>
          )}
          {failure.requestId && ` Reference: ${failure.requestId}`}
        </Alert>
      )}
      {highlighted.length > 0 && (
        <Alert severity="error">
          Check the highlighted fields: {highlighted.map((name) => LABELS[name]).join(', ')}.
        </Alert>
      )}
      <Box>
        <Typography variant="body2">
          Each of these is replaced when the message is sent. Write it with its braces.
        </Typography>
        <Box component="ul" sx={{ m: 0, mt: 2, pl: 5 }}>
          {placeholders.map((name) => (
            <Typography key={name} component="li" variant="body2">
              <code>{`{${name}}`}</code>
              {placeholderMeaning(name) && `: ${placeholderMeaning(name) ?? ''}`}
            </Typography>
          ))}
        </Box>
      </Box>
      {message.channel === 'EMAIL' && (
        <TextField
          label={LABELS.subject}
          required
          name={subject.name}
          value={subject.value}
          onChange={subject.onChange}
          onBlur={subject.onBlur}
          inputRef={subject.ref}
          error={Boolean(errors.subject)}
          helperText={errors.subject?.message ?? 'One line, at most 200 characters.'}
          autoComplete="off"
          slotProps={{ htmlInput: { lang: message.language } }}
        />
      )}
      <TextField
        label={LABELS.body}
        required
        multiline
        minRows={message.channel === 'EMAIL' ? 8 : 4}
        name={body.name}
        value={body.value}
        onChange={body.onChange}
        onBlur={body.onBlur}
        inputRef={body.ref}
        error={Boolean(errors.body)}
        helperText={errors.body?.message ?? count}
        slotProps={{ htmlInput: { lang: message.language } }}
      />
      {set === 'own' && (
        <FormControl>
          <FormControlLabel
            label="Send this wording"
            control={
              <Checkbox
                name={active.name}
                checked={active.value}
                onChange={active.onChange}
                onBlur={active.onBlur}
                slotProps={{
                  input: { ref: active.ref, 'aria-describedby': 'message-active-help' },
                }}
              />
            }
          />
          <FormHelperText id="message-active-help">
            Clear it to keep this wording and send the platform&apos;s instead.
          </FormHelperText>
        </FormControl>
      )}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button
          component={NextLink}
          href={messageHref(message, set)}
          variant="outlined"
          disabled={pending}
        >
          Cancel
        </Button>
        <Button type="submit" variant="contained" loading={pending}>
          Save wording
        </Button>
      </Box>
    </Box>
  );
}
