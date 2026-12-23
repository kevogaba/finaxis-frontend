'use client';

import { startTransition, useActionState, useEffect, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { useForm, useFormState } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { createPostingRuleAction } from '../posting-rule-actions';
import { RULE_FIELD_NAMES, ruleFormSchema, type RuleFormValues } from '../rule-form-schema';
import { unconfirmed } from './unconfirmed';

/** Create a rule: what it is called, then which event it answers. Nothing here can change later. */
export function RuleForm({ contextOrganisationId }: { contextOrganisationId?: string }) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { control, register, handleSubmit, setError } = useForm<RuleFormValues>({
    resolver: zodResolver(ruleFormSchema),
    defaultValues: {
      code: '',
      name: '',
      description: '',
      eventCode: '',
      productClass: '',
      currencyCode: '',
    },
  });
  useUnsavedForm(control);
  const { errors } = useFormState({ control });
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await createPostingRuleAction(previous, formData);
      } catch (caught) {
        unstable_rethrow(caught);
        return unconfirmed();
      }
    },
    null,
  );
  const failure = state && !state.ok ? state : null;

  useEffect(() => {
    if (failure) applyFieldErrors(setError, failure.fieldErrors, RULE_FIELD_NAMES);
  }, [failure, setError]);

  const onValid = (values: RuleFormValues) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    for (const name of RULE_FIELD_NAMES) formData.set(name, values[name]);
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

  const field = (name: keyof RuleFormValues, help?: string) => ({
    ...register(name),
    error: Boolean(errors[name]),
    helperText: errors[name]?.message ?? help,
  });

  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event) => {
        void handleSubmit(onValid)(event);
      }}
      sx={{ p: 4.5, display: 'grid', gap: 4 }}
    >
      {failure && (
        <Alert severity="error">
          {failure.formError}
          {failure.requestId && ` Reference: ${failure.requestId}`}
        </Alert>
      )}
      <Box sx={{ display: 'grid', gap: 4, maxWidth: 640 }}>
        <TextField
          label="Code"
          required
          {...field('code', 'Letters, digits, dots, underscores or hyphens, e.g. LOAN-REPAYMENT.')}
          slotProps={{ htmlInput: { maxLength: 64, spellCheck: false } }}
        />
        <TextField
          label="Name"
          required
          {...field('name')}
          slotProps={{ htmlInput: { maxLength: 200 } }}
        />
        <TextField
          label="Description"
          multiline
          minRows={2}
          {...field('description')}
          slotProps={{ htmlInput: { maxLength: 1000 } }}
        />
      </Box>
      <Box component="section" aria-labelledby="rule-answers-heading" sx={{ maxWidth: 640 }}>
        <Typography id="rule-answers-heading" component="h2" variant="h5">
          When the rule applies
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1, mb: 4 }}>
          The platform doesn&apos;t check these words against a list. A misspelt one is accepted,
          and the rule then never applies.
        </Typography>
        <Box sx={{ display: 'grid', gap: 4 }}>
          <TextField
            label="Event code"
            required
            {...field(
              'eventCode',
              'The business event that posts, exactly as the product sends it, e.g. SAVINGS_DEPOSIT.',
            )}
            slotProps={{ htmlInput: { maxLength: 64, spellCheck: false } }}
          />
          <TextField
            label="Product class"
            {...field('productClass', 'Leave blank for any product, or name one, e.g. SAVINGS.')}
            slotProps={{ htmlInput: { maxLength: 64, spellCheck: false } }}
          />
          <TextField
            label="Currency"
            {...field('currencyCode', 'Leave blank for any currency, or name one, e.g. USD.')}
            slotProps={{ htmlInput: { maxLength: 3, spellCheck: false } }}
          />
        </Box>
      </Box>
      <Alert severity="info">
        None of this can be changed after you create the rule, and a rule can&apos;t be deleted.
        Check it now. The accounts come next, in the rule&apos;s first version.
      </Alert>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button
          component={NextLink}
          href="/accounting/posting-rules"
          variant="outlined"
          disabled={pending}
        >
          Cancel
        </Button>
        <Button type="submit" variant="contained" loading={pending}>
          Create rule
        </Button>
      </Box>
    </Box>
  );
}
