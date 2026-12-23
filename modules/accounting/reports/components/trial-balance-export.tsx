'use client';

import { useId, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { HeaderActions } from '@/components/data-display/header-actions';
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
 * closing journals, so when the page leaves them out a note says that the two differ.
 */
export function TrialBalanceExport({ query, includesClosing }: TrialBalanceExportProps) {
  const noteId = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const download = async () => {
    if (pending) return;
    setError(null);
    setPending(true);
    const result = await downloadFile(`${EXPORT_PATH}?${query}`, 'trial-balance.csv');
    setPending(false);
    if (!result.ok) setError(trialBalanceExportFailure(result.status, result.code));
  };

  return (
    <Box
      role="group"
      aria-label="Trial balance export"
      aria-describedby={includesClosing ? noteId : undefined}
      sx={{ display: 'grid', gap: 1, justifyItems: { xs: 'start', sm: 'end' }, maxWidth: 360 }}
    >
      <HeaderActions
        subject="trial balance"
        secondary={{
          id: 'export',
          label: pending ? 'Exporting…' : 'Export CSV',
          onSelect: () => void download(),
        }}
      />
      {includesClosing && (
        <Typography id={noteId} variant="body2" sx={{ color: 'text.secondary' }}>
          The file includes the closing journals.
        </Typography>
      )}
      {error && <Alert severity="error">{error}</Alert>}
    </Box>
  );
}
