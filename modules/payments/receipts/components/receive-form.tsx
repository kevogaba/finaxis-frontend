'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { formatCash } from '../../tills/till-rules';
import { receiveMoney } from '../receipt-actions';
import type { MemberObligations } from '../receipt-contract';
import { receivePath, RECEIPTS_PATH, type ObligationRow, type Payer } from '../receipt-rules';
import {
  PAYER_MAX,
  paymentSchema,
  REFERENCE_MAX,
  splitRows,
  type PaymentValues,
} from '../take-cash-form';
import { SplitSection, splitLabels } from './split-section';

const LABELS = {
  reference: 'Bank or provider’s reference',
  arrivedOn: 'Date it arrived',
  payer: 'What the payer wrote',
} as const;

/** The bank's own details of money already in an account and, for a member, what it pays. */
export function ReceiveForm({
  accountId,
  payer,
  amount,
  currencyCode,
  today,
  read,
  rows,
  contextOrganisationId,
}: {
  accountId: string;
  payer: Payer;
  amount: string;
  currencyCode: string;
  /** Today's business date, `yyyy-mm-dd`. */
  today: string;
  /** What the member can pay and what this amount would pay; `null` for anybody else's money. */
  read: MemberObligations | null;
  /** The same obligations, in the same order, as the table names them. */
  rows: readonly ObligationRow[];
  contextOrganisationId: string;
}) {
  const schema = useMemo(
    () =>
      paymentSchema(
        currencyCode,
        amount,
        rows.map(({ accepts }) => accepts),
        today,
      ),
    [currencyCode, amount, rows, today],
  );
  const form = useForm<PaymentValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...{ reference: '', arrivedOn: '', payer: '', changed: false },
      parts: read === null ? [] : splitRows(read),
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const changed = useWatch({ control, name: 'changed' });
  const state = useDraftForm(form, {
    action: receiveMoney,
    labels: { ...LABELS, ...splitLabels(changed, rows) },
    sent: {
      ...{ accountId, currencyCode, amount, from: payer.from },
      payerId: payer.from === 'unknown' ? '' : payer.id,
    },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel={`Record ${formatCash(amount, currencyCode)}`}
      cancelHref={RECEIPTS_PATH}
      reloadHref={receivePath(accountId, amount, payer)}
    >
      <DraftTextField
        control={control}
        name="reference"
        label={LABELS.reference}
        required
        maxLength={REFERENCE_MAX}
        help="As the statement shows it. The same reference is never recorded twice for an account."
      />
      <DraftTextField
        control={control}
        name="arrivedOn"
        label={LABELS.arrivedOn}
        type="date"
        required
      />
      <DraftTextField
        control={control}
        name="payer"
        label={LABELS.payer}
        maxLength={PAYER_MAX}
        help="Optional. A name or note that came with the money."
      />
      {read !== null && <SplitSection form={form} amount={amount} read={read} rows={rows} />}
    </DraftForm>
  );
}
