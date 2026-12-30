'use client';

import { useFieldArray, useFormState, useWatch, type Control } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormHelperText from '@mui/material/FormHelperText';
import Typography from '@mui/material/Typography';
import {
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import type { ColumnMeaning, FileKind } from '../file-layout-contract';
import { MAX_COLUMNS, TEXT_MAX, usesMeaning, type LayoutFormValues } from '../file-layout-form';
import { columnsOf, isWritten, MEANING_LABELS } from '../file-layout-rules';
import { valuesIn, type SampleTable } from '../file-layout-sample';

/** Which column of the file is which. With a sample each of its columns is a row to match; without
 * one the rows are typed. */
export function ColumnsStep({
  control,
  kind,
  table,
}: {
  control: Control<LayoutFormValues>;
  kind: FileKind;
  table: SampleTable | null;
}) {
  const { fields, append, remove, swap } = useFieldArray({ control, name: 'columns' });
  const [columns, hasHeader] = useWatch({ control, name: ['columns', 'hasHeader'] });
  const { errors } = useFormState({ control });
  const whole = errors.columns?.root?.message ?? errors.columns?.message;
  const written = isWritten(kind);
  const typesPlace = table === null && hasHeader === 'false' && !written;
  const options = columnsOf(kind).map((meaning) => ({
    value: meaning,
    label: MEANING_LABELS[meaning],
  }));

  /** What the sample holds in the column with this meaning, as a hint for its codes. */
  const seen = (meaning: ColumnMeaning) => {
    const column = columns.find((entry) => entry.meaning === meaning);
    const values = table && column ? valuesIn(table, Number(column.position) - 1) : [];
    return values.length === 0 ? '' : ` In the sample: ${values.join(', ')}.`;
  };

  return (
    <>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        {table
          ? written
            ? 'Say what goes in each column of the sample. Remove a column the file should not have.'
            : 'Say what each column of the sample is. Leave the ones we don’t need as Not used.'
          : written
            ? 'List the columns in the order the file has them.'
            : 'List the columns we need. The file can have others: they are passed over.'}
      </Typography>
      {whole && <Alert severity="error">{whole}</Alert>}
      <Box role="group" aria-label="Columns" sx={{ display: 'grid', gap: 3 }}>
        {fields.map((field, index) => {
          const column = columns[index];
          if (!column) return null;
          const number = index + 1;
          const heading =
            column.header === '' ? `Column ${column.position || number}` : column.header;
          // A column added beside the sample's own has no place in it.
          const inSample = table !== null && column.position !== '';
          const first = table?.rows[0]?.cells[Number(column.position) - 1]?.trim();
          const headingError = errors.columns?.[index]?.header?.message;
          return (
            <Box
              key={field.id}
              role="group"
              aria-label={`Column ${number}`}
              sx={{
                display: 'grid',
                gap: 3,
                alignItems: 'start',
                p: 3,
                border: 1,
                borderColor: 'divider',
                borderRadius: 2,
                gridTemplateColumns: {
                  xs: 'minmax(0, 1fr)',
                  md: 'minmax(0, 1fr) minmax(0, 1fr) auto',
                },
              }}
            >
              {!inSample && hasHeader === 'true' ? (
                <DraftTextField
                  control={control}
                  name={`columns.${index}.header`}
                  label={`Heading ${number}`}
                  required
                  maxLength={TEXT_MAX}
                  help="Exactly as the file writes it."
                />
              ) : typesPlace ? (
                <DraftTextField
                  control={control}
                  name={`columns.${index}.position`}
                  label={`Place in the line ${number}`}
                  required
                  maxLength={3}
                  help="1 for the first column."
                />
              ) : (
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 650, overflowWrap: 'anywhere' }}>
                    {heading}
                  </Typography>
                  {inSample && (
                    <Typography
                      variant="body2"
                      sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}
                    >
                      {first ? `First line: ${first}` : 'Empty on the first line'}
                    </Typography>
                  )}
                  {headingError && <FormHelperText error>{headingError}</FormHelperText>}
                </Box>
              )}
              <Box sx={{ display: 'grid', gap: 3 }}>
                <DraftSelect
                  control={control}
                  name={`columns.${index}.meaning`}
                  label={`What column ${number} is`}
                  required={table === null || written}
                  emptyLabel="Not used"
                  help=""
                  options={options}
                />
                {column.meaning === 'FIXED_TEXT' && (
                  <DraftTextField
                    control={control}
                    name={`columns.${index}.text`}
                    label={`Text in column ${number}`}
                    required
                    maxLength={TEXT_MAX}
                  />
                )}
              </Box>
              {(table === null || written) && (
                <Box sx={{ display: 'flex', gap: 1, justifyContent: 'flex-end' }}>
                  {written && index > 0 && (
                    <Button
                      aria-label={`Move column ${number} up`}
                      onClick={() => {
                        swap(index, index - 1);
                      }}
                    >
                      Move up
                    </Button>
                  )}
                  <Button
                    aria-label={`Remove column ${number}`}
                    onClick={() => {
                      remove(index);
                    }}
                  >
                    Remove
                  </Button>
                </Box>
              )}
            </Box>
          );
        })}
      </Box>
      {(table === null || written) && fields.length < MAX_COLUMNS && (
        <Box>
          <Button
            variant="outlined"
            onClick={() => {
              append({ header: '', position: '', meaning: '', text: '' });
            }}
          >
            Add column
          </Button>
        </Box>
      )}
      {usesMeaning({ columns }, 'DIRECTION') && (
        <>
          <DraftTextField
            control={control}
            name="inCodes"
            label="Money in is marked"
            required
            help={`What the file writes for money in, such as CR. Separate several with commas.${seen('DIRECTION')}`}
          />
          <DraftTextField
            control={control}
            name="outCodes"
            label="Money out is marked"
            required
            help={`What the file writes for money out, such as DR.${seen('DIRECTION')}`}
          />
        </>
      )}
      {usesMeaning({ columns }, 'STATUS') && (
        <DraftTextField
          control={control}
          name="acceptedStatuses"
          label="Only lines with the status"
          required
          help={`Such as Completed. Separate several with commas. Other lines are passed over.${seen('STATUS')}`}
        />
      )}
    </>
  );
}
