'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useController, useForm, useWatch, type Control } from 'react-hook-form';
import { DescriptionList } from '@/components/data-display/description-list';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { compareAmounts } from '@/lib/accounting/money';
import {
  DraftFieldset,
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { differenceText, formatCash } from '../../tills/till-rules';
import {
  countedTotal,
  countSchema,
  differenceOf,
  lineAmount,
  REASON_MAX,
  type CountValues,
} from '../count-form';
import { countTill } from '../my-till-actions';
import { COUNT_PATH, MY_TILL_PATH } from '../my-till-rules';

function NoteRow({
  control,
  index,
  value,
  currencyCode,
}: {
  control: Control<CountValues>;
  index: number;
  value: string;
  currencyCode: string;
}) {
  const { field, fieldState } = useController({ control, name: `counts.${index}.count` });
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 3, alignItems: 'center' }}>
      <TextField
        label={formatCash(value, currencyCode)}
        name={field.name}
        value={field.value}
        onChange={field.onChange}
        onBlur={field.onBlur}
        inputRef={field.ref}
        error={Boolean(fieldState.error)}
        helperText={fieldState.error?.message}
        autoComplete="off"
        slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 6 } }}
      />
      <Typography sx={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
        {formatCash(lineAmount(value, field.value, currencyCode), currencyCode)}
      </Typography>
    </Box>
  );
}

/**
 * What the holder counted, note by note, beside what the till should hold. The notes are one count, so
 * they stay on one page however many the institution uses (the eight-field rule is about different
 * questions).
 */
export function CountTillForm({
  sessionId,
  currencyCode,
  expected,
  denominations,
  contextOrganisationId,
}: {
  sessionId: string;
  currencyCode: string;
  expected: string;
  /** The notes and coins the institution counts, the largest first; none asks for the total alone. */
  denominations: readonly string[];
  contextOrganisationId: string;
}) {
  const schema = useMemo(() => countSchema(currencyCode, expected), [currencyCode, expected]);
  const form = useForm<CountValues>({
    resolver: zodResolver(schema) as never,
    defaultValues: {
      counts: denominations.map((value) => ({ value, count: '' })),
      total: '',
      reason: '',
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const counts = useWatch({ control, name: 'counts' });
  const total = useWatch({ control, name: 'total' });
  const counted = countedTotal({ counts, total }, currencyCode);
  const difference = counted === null ? null : differenceOf(counted, expected);
  const differs = difference !== null && compareAmounts(difference, '0') !== 0;
  const labels = {
    ...Object.fromEntries(
      denominations.map((value, index) => [
        `counts.${String(index)}.count`,
        formatCash(value, currencyCode),
      ]),
    ),
    ...(denominations.length === 0 && { total: `Counted (${currencyCode})` }),
    reason: 'Why is it different?',
  };
  const state = useDraftForm(form, {
    action: countTill,
    labels,
    sent: { sessionId, currencyCode },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Save the count"
      cancelHref={MY_TILL_PATH}
      reloadHref={COUNT_PATH}
    >
      {denominations.length === 0 ? (
        <DraftTextField
          control={control}
          name="total"
          label={`Counted (${currencyCode})`}
          required
          maxLength={24}
          help="All the cash in the till. Enter 0 if it is empty."
        />
      ) : (
        <DraftFieldset title="How many of each">
          {denominations.map((value, index) => (
            <NoteRow
              key={value}
              control={control}
              index={index}
              value={value}
              currencyCode={currencyCode}
            />
          ))}
        </DraftFieldset>
      )}
      <Box role="status">
        <DescriptionList
          items={[
            {
              label: 'Counted',
              value: counted === null ? 'Not yet' : formatCash(counted, currencyCode),
            },
            { label: 'Should be there', value: formatCash(expected, currencyCode) },
            { label: 'Difference', value: differenceText(difference, currencyCode) ?? 'Not yet' },
          ]}
        />
      </Box>
      {differs && (
        <Alert severity="warning">
          Count once more if you aren’t sure. A supervisor decides on the difference before you can
          close.
        </Alert>
      )}
      <DraftTextField
        control={control}
        name="reason"
        label={labels.reason}
        required={differs}
        maxLength={REASON_MAX}
        help={differs ? undefined : 'Only when the count is different.'}
      />
    </DraftForm>
  );
}
