'use client';

import { useId, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import FileDownloadOutlined from '@mui/icons-material/FileDownloadOutlined';
import { downloadFile } from '@/lib/download-file';
import { trialBalanceExportFailure } from '../trial-balance-export';

const EXPORT_PATH = '/api/tenant/accounting/trial-balance/export';

interface TrialBalanceExportProps {
  /** The report's own span and branch, as a query string. */
  query: string;
  /** The page leaves closing journals out; the file can't, so the button says so. */
  includesClosing: boolean;
}

/**
 * Downloads the trial balance on the page as a CSV. The platform's file always includes year-end
 * closing journals, so when the page leaves them out the button says that the two differ.
 */
export function TrialBalanceExport({ query, includesClosing }: TrialBalanceExportProps) {
  const noteId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const download = async () => {
    setError(null);
    setPending(true);
    const result = await downloadFile(`${EXPORT_PATH}?${query}`, 'trial-balance.csv');
    setPending(false);
    if (!result.ok) setError(trialBalanceExportFailure(result.status, result.code));
  };

  return (
    <Box sx={{ display: 'grid', gap: 1, justifyItems: { xs: 'start', sm: 'end' }, maxWidth: 360 }}>
      <Button
        variant="outlined"
        loading={pending}
        loadingPosition="start"
        startIcon={<FileDownloadOutlined aria-hidden="true" />}
        aria-describedby={includesClosing ? noteId : undefined}
        onClick={() => void download()}
      >
        Export CSV
      </Button>
      {includesClosing && (
        <Typography id={noteId} variant="body2" sx={{ color: 'text.secondary' }}>
          The file includes the closing journals.
        </Typography>
      )}
      {error && <Alert severity="error">{error}</Alert>}
    </Box>
  );
}
