'use client';

import { useRef, useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormHelperText from '@mui/material/FormHelperText';
import Typography from '@mui/material/Typography';
import UploadFileOutlined from '@mui/icons-material/UploadFileOutlined';
import { openSample, type Sample } from '../file-layout-sample';

/** An optional sample of the file. It is read here, in the browser, and never sent. */
export function SampleField({
  sample,
  onChange,
}: {
  sample: Sample | null;
  onChange: (sample: Sample | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef<File | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const choose = async (file: File) => {
    latest.current = file;
    const opened = await openSample(file);
    // Only the last file chosen counts, whichever is read first.
    if (latest.current !== file) return;
    setProblem(typeof opened === 'string' ? opened : null);
    onChange(typeof opened === 'string' ? null : opened);
  };
  return (
    <Box role="group" aria-label="Sample file" sx={{ display: 'grid', gap: 2 }}>
      <Typography variant="subtitle2" component="p">
        Sample file
      </Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 3 }}>
        <input
          ref={input}
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          aria-label="Sample file"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Cleared, so choosing the corrected file under the same name counts as a choice.
            event.target.value = '';
            if (file) void choose(file);
          }}
        />
        <Button
          variant="outlined"
          startIcon={<UploadFileOutlined />}
          onClick={() => input.current?.click()}
        >
          {sample === null ? 'Choose a sample' : 'Choose another sample'}
        </Button>
        {sample !== null && (
          <Button
            onClick={() => {
              latest.current = null;
              onChange(null);
            }}
          >
            Remove sample
          </Button>
        )}
        <Typography role="status" variant="body2" sx={{ overflowWrap: 'anywhere' }}>
          {sample?.name ?? 'No sample chosen.'}
        </Typography>
      </Box>
      <FormHelperText error={problem !== null} role={problem === null ? undefined : 'alert'}>
        {problem ??
          'Optional. A CSV file you already have fills in most of this form. It stays on this device: it is not uploaded or saved.'}
      </FormHelperText>
    </Box>
  );
}
