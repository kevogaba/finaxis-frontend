'use client';

import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch, type Resolver } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftPicker,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import {
  DraftWizard,
  type DraftStep,
} from '@/modules/members/applications/components/draft-wizard';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { createFileLayout } from '../file-layout-actions';
import { DELIMITERS, ENCODINGS, FILE_KINDS } from '../file-layout-contract';
import {
  CODE_MAX,
  LAYOUT_DEFAULTS,
  layoutFormSchema,
  NAME_MAX,
  type LayoutFormValues,
} from '../file-layout-form';
import {
  dateFormatLabel,
  DATE_PATTERNS,
  DELIMITER_LABELS,
  ENCODING_LABELS,
  isWritten,
  KIND_CHOICES,
  LAYOUTS_PATH,
  MARK_LABELS,
} from '../file-layout-rules';
import { guess, NOT_READABLE, sampleTable, startColumns, type Sample } from '../file-layout-sample';
import { CheckStep } from './check-step';
import { ColumnsStep } from './columns-step';
import { SampleField } from './sample-field';

const optionsOf = <T extends string>(values: readonly T[], labels: Record<T, string>) =>
  values.map((value) => ({ value, label: labels[value] }));
const marks = (values: readonly string[]) =>
  values.map((value) => ({ value, label: MARK_LABELS[value] ?? value }));

const FORMAT_CHOICES = [
  { value: 'CSV', label: 'CSV (each bank has its own columns)' },
  { value: 'CAMT_053', label: 'camt.053 (bank standard)' },
  { value: 'MT940', label: 'MT940 (bank standard)' },
];
const DATE_CHOICES = DATE_PATTERNS.map((pattern) => ({
  value: pattern,
  label: dateFormatLabel(pattern),
}));

/** A new file layout, in steps. A sample chosen first fills in most of it and shows, before
 * anything is saved, how real lines would be read. */
export function FileLayoutWizard({ contextOrganisationId }: { contextOrganisationId: string }) {
  const [sample, setSample] = useState<Sample | null>(null);
  const form = useForm<LayoutFormValues>({
    // The form holds '' for a choice not made yet, which the schema refuses.
    resolver: zodResolver(layoutFormSchema) as unknown as Resolver<LayoutFormValues>,
    defaultValues: LAYOUT_DEFAULTS,
  });
  const { control, getValues, setValue } = form;
  useUnsavedForm(control);
  const [kind, format, encoding, delimiter, hasHeader, skipLines, footerLines] = useWatch({
    control,
    name: ['kind', 'format', 'encoding', 'delimiter', 'hasHeader', 'skipLines', 'footerLines'],
  });
  const written = kind !== '' && isWritten(kind);
  const standard = kind === 'STATEMENT' && format !== 'CSV';
  const table = useMemo(
    () =>
      sample === null || standard
        ? null
        : sampleTable(sample, { encoding, delimiter, hasHeader, skipLines, footerLines }),
    [sample, standard, encoding, delimiter, hasHeader, skipLines, footerLines],
  );

  const chooseSample = (next: Sample | null) => {
    setSample(next);
    if (next === null) return;
    const { encoding: characters, ...read } = guess(next.bytes);
    if (characters) setValue('encoding', characters);
    for (const name of Object.keys(read) as (keyof typeof read)[]) {
      const value = read[name];
      if (value !== undefined) setValue(name, value);
    }
  };

  const steps: DraftStep<LayoutFormValues>[] = [
    {
      label: 'The file',
      helper: 'What it is and its name',
      labels: { kind: 'Used for', format: 'File type', name: 'Name', code: 'Code' },
      onContinue: () => {
        // Only a statement skips lines at its ends.
        if (!written) return;
        setValue('footerLines', '0');
        if (sample === null) setValue('skipLines', '0');
      },
      content: (
        <>
          <DraftSelect
            control={control}
            name="kind"
            label="Used for"
            required
            options={optionsOf(FILE_KINDS, KIND_CHOICES)}
            onChosen={(chosen) => {
              // Only a statement can be a published standard, and only it shows the choice.
              if (chosen !== 'STATEMENT') setValue('format', 'CSV');
            }}
          />
          {kind === 'STATEMENT' && (
            <DraftSelect
              control={control}
              name="format"
              label="File type"
              required
              options={FORMAT_CHOICES}
              help="Choose a bank standard only if the bank says its files follow it."
            />
          )}
          <DraftTextField
            control={control}
            name="name"
            label="Name"
            required
            maxLength={NAME_MAX}
            help="Such as the bank and the kind of file."
          />
          <DraftTextField
            control={control}
            name="code"
            label="Code"
            required
            maxLength={CODE_MAX}
            help="Your own short code, such as BANK_STATEMENT. It can't be changed later."
          />
          {kind !== '' && !standard && <SampleField sample={sample} onChange={chooseSample} />}
        </>
      ),
    },
    ...(standard
      ? []
      : ([
          {
            label: 'How it is written',
            helper: 'Separators, dates and amounts',
            labels: {
              delimiter: 'Columns are separated by',
              hasHeader: 'Line of headings',
              skipLines: 'Lines to skip at the start',
              footerLines: 'Lines to skip at the end',
              dateFormat: 'Dates look like',
              decimalSeparator: 'Decimal mark',
              groupSeparator: 'Thousands mark',
              encoding: 'Characters',
            },
            onContinue: () => {
              if (kind === '') return;
              setValue('fromSample', table !== null);
              setValue('columns', startColumns(kind, table, getValues('columns')), {
                shouldDirty: true,
              });
            },
            content: (
              <>
                {sample !== null &&
                  (table === null ? (
                    <Alert severity="warning">{NOT_READABLE}</Alert>
                  ) : (
                    <Alert severity="info">
                      {hasHeader === 'true'
                        ? `Headings found in the sample: ${table.headers.filter(Boolean).join(', ')}.`
                        : `The sample has ${String(table.headers.length)} columns.`}{' '}
                      These answers were read from it. Check them.
                    </Alert>
                  ))}
                <DraftSelect
                  control={control}
                  name="delimiter"
                  label="Columns are separated by"
                  required
                  options={optionsOf(DELIMITERS, DELIMITER_LABELS)}
                />
                <DraftSelect
                  control={control}
                  name="hasHeader"
                  label="Line of headings"
                  required
                  options={[
                    { value: 'true', label: 'Yes, the first line names the columns' },
                    { value: 'false', label: 'No' },
                  ]}
                />
                {!written && (
                  <>
                    <DraftTextField
                      control={control}
                      name="skipLines"
                      label="Lines to skip at the start"
                      required
                      maxLength={3}
                      help="Lines above the headings, such as the bank's name and the period."
                    />
                    <DraftTextField
                      control={control}
                      name="footerLines"
                      label="Lines to skip at the end"
                      required
                      maxLength={3}
                      help="Such as a line of totals."
                    />
                  </>
                )}
                {kind === 'STATEMENT' && (
                  <DraftPicker
                    control={control}
                    name="dateFormat"
                    label="Dates look like"
                    required
                    options={DATE_CHOICES}
                    help="How the file writes 28 December 2026."
                  />
                )}
                <DraftSelect
                  control={control}
                  name="decimalSeparator"
                  label="Decimal mark"
                  required
                  options={marks(['.', ','])}
                />
                {!written && (
                  <DraftSelect
                    control={control}
                    name="groupSeparator"
                    label="Thousands mark"
                    emptyLabel="None"
                    help="Between thousands, as the comma in 1,500.00."
                    options={marks([',', '.', ' ', "'"])}
                  />
                )}
                <DraftSelect
                  control={control}
                  name="encoding"
                  label="Characters"
                  required
                  options={optionsOf(ENCODINGS, ENCODING_LABELS)}
                  help="Change it only if names come out with wrong letters."
                />
              </>
            ),
          },
          {
            label: 'The columns',
            helper: 'Which column is which',
            wide: true,
            labels: {
              columns: 'Columns',
              inCodes: 'Money in is marked',
              outCodes: 'Money out is marked',
              acceptedStatuses: 'Only lines with the status',
            },
            content:
              kind === '' ? null : <ColumnsStep control={control} kind={kind} table={table} />,
          },
        ] satisfies DraftStep<LayoutFormValues>[])),
    {
      label: 'Try it',
      helper: 'Check, then save',
      wide: true,
      labels: {},
      content: <CheckStep values={getValues()} table={table} />,
    },
  ];

  const state = useDraftForm(form, {
    action: createFileLayout,
    labels: Object.assign(
      {},
      ...steps.map(({ labels }) => labels),
    ) as DraftStep<LayoutFormValues>['labels'],
    contextOrganisationId,
  });

  return (
    <DraftWizard
      label="New file layout"
      form={form}
      state={state}
      steps={steps}
      submitLabel="Save layout"
      cancelHref={LAYOUTS_PATH}
      reloadHref={LAYOUTS_PATH}
      reloadLabel="See the file layouts"
    />
  );
}
