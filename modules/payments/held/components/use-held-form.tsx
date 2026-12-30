'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { DraftForm } from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { SplitSection, splitLabels } from '../../receipts/components/split-section';
import type { MemberObligations } from '../../receipts/receipt-contract';
import type { ObligationRow } from '../../receipts/receipt-rules';
import { splitRows, type PaymentValues } from '../../receipts/take-cash-form';
import { applyHeldMoney } from '../held-actions';
import { givenAway, heldPaymentSchema } from '../held-form';
import { heldMoneyPath, memberPaymentsPath } from '../held-rules';

/** What held money pays, as the by-laws have it or as somebody changes it. */
export function UseHeldForm({
  memberId,
  branchId,
  held,
  read,
  rows,
  contextOrganisationId,
}: {
  memberId: string;
  branchId: string;
  /** All that the branch holds for the member. */
  held: string;
  /** What the member can pay and what all of it would pay, as the platform just answered. */
  read: MemberObligations;
  rows: readonly ObligationRow[];
  contextOrganisationId: string;
}) {
  const { currencyCode } = read;
  const parts = splitRows(read);
  // Where nothing is due the by-laws pay nothing, so somebody has to say what the money is for.
  const usual = givenAway({ parts }) !== null;
  const schema = useMemo(
    () =>
      heldPaymentSchema(
        currencyCode,
        held,
        rows.map(({ accepts }) => accepts),
      ),
    [currencyCode, held, rows],
  );
  const form = useForm<PaymentValues>({
    resolver: zodResolver(schema),
    defaultValues: { reference: '', arrivedOn: '', payer: '', changed: !usual, parts },
  });
  const { control } = form;
  useUnsavedForm(control);
  const changed = useWatch({ control, name: 'changed' });
  const state = useDraftForm(form, {
    action: applyHeldMoney,
    labels: splitLabels(changed, rows),
    sent: { memberId, branchId, currencyCode, held },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Pay with this money"
      cancelHref={memberPaymentsPath(memberId)}
      reloadHref={heldMoneyPath(memberId, branchId)}
    >
      <SplitSection form={form} amount={held} read={read} rows={rows} usual={usual} />
    </DraftForm>
  );
}
