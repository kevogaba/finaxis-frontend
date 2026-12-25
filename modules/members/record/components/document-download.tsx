'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { downloadFile, type DownloadResult } from '@/lib/download-file';

function failureMessage({ status, code }: Extract<DownloadResult, { ok: false }>): string {
  if (status === 401) return 'Your session has ended. Reload the page to sign in again.';
  if (status === 403) return "You don't have access to this document.";
  if (status === 404) return 'This document was replaced or removed. Reload the page.';
  if (status === 429) return 'Too many downloads. Wait a minute and try again.';
  return code === 'document_store.integrity_failed'
    ? 'The stored file is damaged. Ask your administrator.'
    : "We couldn't download this. Try again in a few minutes.";
}

/** Saves one document, or says beside the button why it can't. */
export function DocumentDownload({
  path,
  name,
  fileName,
}: {
  path: string;
  /** What a reader calls it, in the button's name. */
  name: string;
  /** Without the ending, which the browser adds from the kind of file. */
  fileName: string;
}) {
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const download = async () => {
    setPending(true);
    setProblem(null);
    const result = await downloadFile(path, fileName);
    setPending(false);
    if (!result.ok) setProblem(failureMessage(result));
  };
  return (
    <Box>
      <Button
        size="small"
        variant="outlined"
        loading={pending}
        aria-label={`Download ${name}`}
        onClick={() => {
          void download();
        }}
      >
        Download
      </Button>
      <Box role="status">
        {problem && (
          <Typography variant="body2" color="error" sx={{ mt: 1, maxWidth: 260 }}>
            {problem}
          </Typography>
        )}
      </Box>
    </Box>
  );
}
