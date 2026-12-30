'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { MY_TILL_PATH } from '../../my-till/my-till-rules';
import { formatCash } from '../../tills/till-rules';
import { takeCash } from '../receipt-actions';
import type { MemberObligations } from '../receipt-contract';
import { takeCashPath } from '../receipt-rules';
import {
  leftOver,
  PAYER_MAX,
  SLIP_NUMBER_MAX,
  splitRows,
  takeCashSchema,
  type TakeCashValues,
} from '../take-cash-form';
import { SplitTable, type SplitRow } from './split-table';

const LABELS = { slipNumber: 'Deposit slip number', payer: 'Paid by, if not the member' } as const;

/** What the cash pays, as the by-laws have it or as the teller changes it, and taking it. */
export function TakeCashForm({
  sessionId,
  memberId,
  amount,
  read,
  rows,
  contextOrganisationId,
}: {
  sessionId: string;
  memberId: string;
  amount: string;
  /** What the member can pay and what this amount would pay, as the platform just answered. */
  read: MemberObligations;
  /** The same obligations, in the same order, as the table names them. */
  rows: readonly SplitRow[];
  contextOrganisationId: string;
}) {
  const { currencyCode } = read;
  const schema = useMemo(
    () =>
      takeCashSchema(
        currencyCode,
        amount,
        rows.map(({ accepts }) => accepts),
      ),
    [currencyCode, amount, rows],
  );
  const form = useForm<TakeCashValues>({
    resolver: zodResolver(schema),
    defaultValues: { slipNumber: '', payer: '', changed: false, parts: splitRows(read) },
  });
  const { control, setValue } = form;
  useUnsavedForm(control);
  const [changed, parts] = useWatch({ control, name: ['changed', 'parts'] });
  const state = useDraftForm(form, {
    action: takeCash,
    labels: {
      ...(changed &&
        Object.fromEntries(rows.map(({ name }, index) => [`parts.${String(index)}.amount`, name]))),
      ...LABELS,
    },
    sent: { sessionId, memberId, currencyCode, amount },
    contextOrganisationId,
  });
  const total = formatCash(amount, currencyCode);
  return (
    <DraftForm
      state={state}
      submitLabel={`Take ${total}`}
      cancelHref={MY_TILL_PATH}
      reloadHref={takeCashPath(memberId, amount)}
    >
      <SplitTable
        control={control}
        rows={rows}
        amounts={parts.map((part) => part.amount)}
        changing={changed}
        total={amount}
        held={changed ? leftOver(amount, parts) : (read.plan?.held ?? '0')}
        currencyCode={currencyCode}
      />
      {rows.length > 0 && !changed && (
        <Button
          variant="text"
          sx={{ justifySelf: 'start' }}
          onClick={() => {
            setValue('changed', true, { shouldDirty: true });
          }}
        >
          Change the split
        </Button>
      )}
      {changed && (
        <>
          <Alert severity="info" role="note">
            Type what the member asks for. Whatever you give to nothing is held for them.
          </Alert>
          <Button
            variant="text"
            sx={{ justifySelf: 'start' }}
            onClick={() => {
              setValue('changed', false, { shouldDirty: true });
              setValue('parts', splitRows(read), { shouldValidate: true });
            }}
          >
            Go back to the usual split
          </Button>
        </>
      )}
      <DraftTextField
        control={control}
        name="slipNumber"
        label={LABELS.slipNumber}
        maxLength={SLIP_NUMBER_MAX}
        help="Optional. Only if the member filled in a slip."
      />
      <DraftTextField control={control} name="payer" label={LABELS.payer} maxLength={PAYER_MAX} />
    </DraftForm>
  );
}
