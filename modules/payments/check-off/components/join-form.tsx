'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormGroup from '@mui/material/FormGroup';
import TextField from '@mui/material/TextField';
import { useController, useForm, useWatch, type Control } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { compareAmounts, sumAmounts } from '@/lib/accounting/money';
import {
  DraftFieldset,
  DraftForm,
  DraftPicker,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { formatCash } from '../../tills/till-rules';
import { joinPayment } from '../remittance-actions';
import type { DifferenceTotal } from '../remittance-contract';
import { gapOf, joinSchemaFor, readPeopleList, type JoinFormValues } from '../remittance-form';
import { DIFFERENCE_LABELS, remittancePath } from '../remittance-rules';

export interface PaymentChoice {
  value: string;
  label: string;
  amount: string;
}

const LABELS = {
  receiptId: 'Their payment',
  results: 'Everybody with this result',
  people: 'People not paid',
} as const;

interface JoinFormProps {
  cycleId: string;
  remittanceId: string;
  fileAmount: string;
  currencyCode: string;
  payments: readonly PaymentChoice[];
  /** Whether the employer has older payments that aren't offered. */
  truncated: boolean;
  totals: readonly DifferenceTotal[];
  contextOrganisationId: string;
}

/** Which payment the file explains and, where that is less than the file, whose money didn't come. */
export function JoinForm({
  cycleId,
  remittanceId,
  fileAmount,
  currencyCode,
  payments,
  truncated,
  totals,
  contextOrganisationId,
}: JoinFormProps) {
  const paidOf = useMemo(
    () => new Map(payments.map(({ value, amount }) => [value, amount])),
    [payments],
  );
  const schema = useMemo(() => joinSchemaFor(fileAmount, paidOf), [fileAmount, paidOf]);
  const form = useForm<JoinFormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...{ receiptId: payments.length === 1 ? (payments[0]?.value ?? '') : '' },
      ...{ results: [], people: '' },
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const paid = paidOf.get(useWatch({ control, name: 'receiptId' }));
  const gap = paid === undefined ? null : gapOf(fileAmount, paid);
  const order = gap === null ? null : compareAmounts(gap, '0');
  const state = useDraftForm(form, {
    action: joinPayment,
    labels: order === 1 ? LABELS : { receiptId: LABELS.receiptId },
    sent: { cycleId, remittanceId, covers: order === 0 ? 'yes' : 'no' },
    contextOrganisationId,
  });
  const older = truncated ? ' Only the latest payments are offered.' : '';
  return (
    <DraftForm
      state={state}
      submitLabel={order === 0 ? 'Credit the members' : 'Submit for approval'}
      cancelHref={remittancePath(cycleId, remittanceId)}
      reloadHref={remittancePath(cycleId, remittanceId)}
      reloadLabel="Open the file"
    >
      <DraftPicker
        control={control}
        name="receiptId"
        label={LABELS.receiptId}
        required
        options={payments}
        help={`Their file says ${formatCash(fileAmount, currencyCode)}.${older}`}
      />
      {order === 0 && (
        <Alert severity="info" role="note">
          This payment covers the whole file, so nobody else has to approve. The members are
          credited as soon as you continue.
        </Alert>
      )}
      {order === 1 && gap !== null && (
        <UnpaidFields control={control} gap={gap} currencyCode={currencyCode} totals={totals} />
      )}
    </DraftForm>
  );
}

function UnpaidFields({
  control,
  gap,
  currencyCode,
  totals,
}: {
  control: Control<JoinFormValues>;
  gap: string;
  currencyCode: string;
  totals: readonly DifferenceTotal[];
}) {
  const { field: results } = useController({ control, name: 'results' });
  const { field: list } = useController({ control, name: 'people' });
  const { people } = useMemo(() => readPeopleList(list.value), [list.value]);
  const offered = totals.filter(({ deducted }) => compareAmounts(deducted, '0') > 0);
  const named = sumAmounts([
    ...offered
      .filter(({ difference }) => results.value.includes(difference))
      .map(({ deducted }) => deducted),
    ...people.flatMap(({ amount }) => (amount === undefined ? [] : [amount])),
  ]);
  const whole = people.filter(({ amount }) => amount === undefined).length;
  return (
    <DraftFieldset title="Whose money didn’t come">
      <Alert severity="info" role="note">
        {`They paid ${formatCash(gap, currencyCode)} less than their file says. Named so far: ${formatCash(named, currencyCode)}`}
        {whole > 0 &&
          `, and ${whole.toLocaleString('en')} ${whole === 1 ? 'person' : 'people'} in full`}
        {'. It must come to exactly the difference.'}
      </Alert>
      <FormGroup aria-label={LABELS.results}>
        {offered.map(({ difference, people: count, deducted }) => (
          <FormControlLabel
            key={difference}
            control={
              <Checkbox
                checked={results.value.includes(difference)}
                onChange={(_event, on) => {
                  results.onChange(
                    on
                      ? [...results.value, difference]
                      : results.value.filter((value) => value !== difference),
                  );
                }}
              />
            }
            label={`Everybody “${DIFFERENCE_LABELS[difference]}”: ${count.toLocaleString('en')}, ${formatCash(deducted, currencyCode)}`}
          />
        ))}
      </FormGroup>
      <DraftTextField
        control={control}
        name="people"
        label={LABELS.people}
        multiline
        help="Optional. One person on each line: their payroll number and what wasn’t paid, such as TF/00102, 500. Without an amount, all of it. You can paste two columns from a spreadsheet."
      />
      <TextField
        type="file"
        label="Or take the list from a file"
        helperText="A text or CSV file with the same two columns. It fills the list above."
        slotProps={{ htmlInput: { accept: '.csv,.txt,text/csv,text/plain' } }}
        onChange={(event) => {
          void (event.target as HTMLInputElement).files?.[0]?.text().then(list.onChange);
        }}
      />
    </DraftFieldset>
  );
}
