'use client';

import { startTransition, useActionState, useEffect, useState } from 'react';
import { unstable_rethrow } from 'next/navigation';
import { Controller, useFieldArray, useForm, useFormState, useWatch } from 'react-hook-form';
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
import { canHoldLeg, type LegAccount } from '../leg-accounts';
import { isShare, legShapeProblems } from '../leg-shape';
import { amendRuleVersionAction, createRuleVersionAction } from '../posting-rule-actions';
import {
  blankLeg,
  MAX_LEGS,
  versionFormSchema,
  type LegFormValues,
  type VersionFormValues,
} from '../version-form-schema';
import { LegCard } from './leg-card';
import { ShapeProblems } from './shape-problems';
import { unconfirmed } from './unconfirmed';

const UNSUITABLE = "A leg names an account it can't post to. Choose another.";
const TRUNCATED =
  "The chart has more accounts than this form can list, so only the first 500 by code are offered. If you can't find an account, check its code in the chart of accounts.";

/** The shape checks, once every leg is filled in enough to judge. */
function problemsOf(legs: readonly LegFormValues[]): string[] {
  const amounts = legs.filter((leg) => leg.kind === 'AMOUNT');
  const ready = amounts.every(
    (leg) => leg.amountSource.trim() !== '' && (leg.isResidual || isShare(leg.percentage.trim())),
  );
  if (!ready) return [];
  return legShapeProblems(
    amounts.map((leg) => ({
      side: leg.side,
      amountSource: leg.amountSource.trim(),
      percentage: leg.percentage.trim(),
      isResidual: leg.isResidual,
      isRounding: false,
    })),
  );
}

interface VersionFormProps {
  ruleId: string;
  /** Edit: the draft being changed. */
  draft?: { id: string; rowVersion: number };
  /** What the form starts with: the draft, or the version being copied. */
  initial?: VersionFormValues;
  accounts: readonly LegAccount[];
  truncated: boolean;
  /** This person can't view the chart of accounts. */
  chartHidden?: boolean;
  cancelHref: string;
  contextOrganisationId?: string;
}

/**
 * Create or edit a version: its first day, a description, and 1 to 50 legs. A draft may be saved
 * before its legs balance; the form says what a submission would be refused for. One idempotency
 * key per mount, so a retry replays.
 */
export function VersionForm({
  ruleId,
  draft,
  initial,
  accounts,
  truncated,
  chartHidden = false,
  cancelHref,
  contextOrganisationId,
}: VersionFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const { control, register, handleSubmit, setError, setValue, trigger } =
    useForm<VersionFormValues>({
      resolver: zodResolver(versionFormSchema),
      defaultValues: initial ?? {
        effectiveFrom: '',
        description: '',
        legs: [blankLeg('DEBIT'), blankLeg('CREDIT')],
      },
    });
  useUnsavedForm(control);
  const { fields, append, remove } = useFieldArray({ control, name: 'legs' });
  const legs = useWatch({ control, name: 'legs' });
  const { errors } = useFormState({ control });
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await (draft
          ? amendRuleVersionAction({ id: draft.id, ruleId }, previous, formData)
          : createRuleVersionAction(ruleId, previous, formData));
      } catch (caught) {
        unstable_rethrow(caught);
        return unconfirmed();
      }
    },
    null,
  );
  const failure = state && !state.ok ? state : null;

  useEffect(() => {
    if (failure) {
      applyFieldErrors(setError, failure.fieldErrors, ['effectiveFrom', 'description']);
    }
  }, [failure, setError]);

  const onValid = (values: VersionFormValues) => {
    const unsuitable = values.legs.some((leg) => {
      if (leg.kind === 'AMOUNT' && leg.target === 'ROLE') return false;
      const account = accounts.find((candidate) => candidate.id === leg.accountId);
      return account !== undefined && !canHoldLeg(account, leg.kind);
    });
    if (unsuitable) {
      setError('root', { message: UNSUITABLE });
      return;
    }
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    if (draft) formData.set('rowVersion', String(draft.rowVersion));
    formData.set('effectiveFrom', values.effectiveFrom);
    formData.set('description', values.description);
    formData.set('legs', JSON.stringify(values.legs));
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

  const atLimit = fields.length >= MAX_LEGS;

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
      {errors.root?.message && <Alert severity="error">{errors.root.message}</Alert>}
      <Box sx={{ display: 'grid', gap: 4, maxWidth: 640 }}>
        <Controller
          name="effectiveFrom"
          control={control}
          render={({ field, fieldState }) => (
            <TextField
              type="date"
              label="First day in force"
              required
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              inputRef={field.ref}
              error={Boolean(fieldState.error)}
              helperText={
                fieldState.error?.message ??
                'A version that replaces another must start after the business date on the day it is approved, so leave time for approval.'
              }
              slotProps={{ inputLabel: { shrink: true } }}
            />
          )}
        />
        <TextField
          label="Description"
          multiline
          minRows={2}
          {...register('description')}
          error={Boolean(errors.description)}
          helperText={errors.description?.message ?? 'Optional. What changed, and why.'}
          slotProps={{ htmlInput: { maxLength: 1000 } }}
        />
      </Box>
      <Box component="section" aria-labelledby="legs-heading">
        <Typography id="legs-heading" component="h2" variant="h5">
          Legs
        </Typography>
        <Typography variant="body2" sx={{ color: 'text.secondary', mt: 1 }}>
          Each leg debits or credits one account with an amount of the event.
        </Typography>
        {chartHidden && (
          <Alert severity="info" sx={{ mt: 3 }}>
            You can&apos;t view the chart of accounts, so you can&apos;t choose a fixed account
            here. Use account roles instead. A leg that already has an account keeps it.
          </Alert>
        )}
        {truncated && (
          <Alert severity="info" sx={{ mt: 3 }}>
            {TRUNCATED}
          </Alert>
        )}
        <Box sx={{ display: 'grid', gap: 4, mt: 4 }}>
          {fields.map((field, index) => (
            <LegCard
              key={field.id}
              control={control}
              setValue={setValue}
              trigger={trigger}
              index={index}
              accounts={accounts}
              atMinimum={fields.length <= 1}
              onRemove={() => {
                remove(index);
              }}
            />
          ))}
          <Box sx={{ display: 'grid', gap: 2, justifyItems: 'start' }}>
            <Button
              variant="outlined"
              disabled={atLimit}
              onClick={() => {
                append(blankLeg(fields.length % 2 === 0 ? 'DEBIT' : 'CREDIT'));
              }}
            >
              Add leg
            </Button>
            {atLimit && (
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                A version can have at most 50 legs.
              </Typography>
            )}
          </Box>
        </Box>
      </Box>
      <ShapeProblems problems={problemsOf(legs)} />
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={cancelHref} variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" variant="contained" loading={pending}>
          {draft ? 'Save changes' : 'Create draft'}
        </Button>
      </Box>
    </Box>
  );
}
