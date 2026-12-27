import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { DescriptionList } from '@/components/data-display/description-list';
import { layoutFormSchema, layoutOf, type LayoutFormValues } from '../file-layout-form';
import {
  FORMAT_LABELS,
  isWritten,
  KIND_LABELS,
  layoutItems,
  MEANING_LABELS,
} from '../file-layout-rules';
import { exampleFile, readSample, type SampleTable } from '../file-layout-sample';
import type { CsvLayout } from '../file-layout-contract';

const SHOWN_LINES = 5;
const SHOWN_PROBLEMS = 5;
const lines = (count: number) => `${String(count)} ${count === 1 ? 'line' : 'lines'}`;

/** What the layout makes of the sample: its first lines, and those it can't read. */
function SampleResult({ table, layout }: { table: SampleTable; layout: CsvLayout }) {
  const reading = readSample(table, layout);
  const problems = reading.lines.filter(({ problem }) => problem !== null);
  const passedOver =
    reading.passedOver === 0
      ? ''
      : ` ${lines(reading.passedOver)} passed over: no money moved, or the status isn't one to read.`;
  return (
    <>
      {problems.length > 0 ? (
        <Alert severity="warning">
          {`${lines(problems.length)} of ${String(reading.lines.length)} can't be read this way, and one is enough to refuse a whole file. Go back and check the layout.`}
          <Box component="ul" sx={{ m: 0, mt: 2, pl: 4 }}>
            {problems.slice(0, SHOWN_PROBLEMS).map(({ line, problem }) => (
              <li key={line}>{`Line ${String(line)}: ${problem ?? ''}`}</li>
            ))}
          </Box>
        </Alert>
      ) : reading.lines.length === 0 ? (
        <Alert severity="warning">{`No line of the sample was read.${passedOver}`}</Alert>
      ) : (
        <Alert severity="success">
          {`${lines(reading.lines.length)} of the sample ${reading.lines.length === 1 ? 'was' : 'were'} read.${passedOver} Check that the values below are right.`}
        </Alert>
      )}
      {reading.lines.length > 0 && (
        <TableContainer tabIndex={0} role="region" aria-label="The sample as read, table">
          <Table size="small" aria-label="The sample as read">
            <TableHead>
              <TableRow>
                {reading.meanings.map((meaning) => (
                  <TableCell key={meaning}>{MEANING_LABELS[meaning]}</TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {reading.lines.slice(0, SHOWN_LINES).map(({ line, values }) => (
                <TableRow key={line}>
                  {values.map((value, index) => (
                    <TableCell key={reading.meanings[index]} sx={{ whiteSpace: 'nowrap' }}>
                      {value || '—'}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </>
  );
}

/** The last step: what the layout does with the sample, and everything that will be saved. */
export function CheckStep({
  values,
  table,
}: {
  values: LayoutFormValues;
  table: SampleTable | null;
}) {
  const parsed = layoutFormSchema.safeParse(values);
  // Every step was checked on the way here.
  if (!parsed.success) return null;
  const { kind, format, name, code } = parsed.data;
  const layout = layoutOf(parsed.data);
  return (
    <>
      {layout === null ? (
        <Typography variant="body2">
          {`${FORMAT_LABELS[format]} is a published standard, so there is nothing to describe: every bank that uses it writes it the same way.`}
        </Typography>
      ) : isWritten(kind) ? (
        <Box sx={{ display: 'grid', gap: 2 }}>
          <Typography variant="subtitle2" component="h3">
            An example of the file, with made-up values
          </Typography>
          <Box
            component="pre"
            tabIndex={0}
            role="region"
            aria-label="Example file"
            sx={{
              m: 0,
              p: 3,
              overflowX: 'auto',
              border: 1,
              borderColor: 'divider',
              borderRadius: 1,
              fontSize: 13,
            }}
          >
            {exampleFile(layout)}
          </Box>
        </Box>
      ) : table ? (
        <SampleResult table={table} layout={layout} />
      ) : (
        <Alert severity="info">
          No sample was read, so this layout hasn&apos;t been tried on a file. You can go back to
          the first step and choose one.
        </Alert>
      )}
      <Box sx={{ mx: -4.5 }}>
        <DescriptionList
          items={[
            { label: 'Name', value: name },
            { label: 'Code', value: code },
            { label: 'Used for', value: KIND_LABELS[kind] },
            { label: 'File type', value: FORMAT_LABELS[format] },
            ...(layout === null ? [] : layoutItems(kind, layout)),
          ]}
        />
      </Box>
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
        A saved layout can&apos;t be changed. If the file changes later, add a new layout and retire
        this one.
      </Typography>
    </>
  );
}
