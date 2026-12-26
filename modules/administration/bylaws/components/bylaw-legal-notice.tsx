import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';
import type { BylawVersion } from '../bylaw-contract';
import { describeBreach } from '../bylaw-rules';

/** What the law says about a version whose values go beyond it, and what puts it right. */
export function BylawLegalNotice({
  version: { versionNumber, status, legalLimitBreaches },
}: {
  version: Pick<BylawVersion, 'versionNumber' | 'status' | 'legalLimitBreaches'>;
}) {
  if (legalLimitBreaches.length === 0) return null;
  return (
    <Alert severity="warning" role="note">
      <AlertTitle>Version {versionNumber} goes beyond the law</AlertTitle>
      <Box component="ul" sx={{ listStyle: 'disc', m: 0, pl: 5 }}>
        {legalLimitBreaches.map((breach) => (
          <li key={breach.parameter}>{describeBreach(breach)}</li>
        ))}
      </Box>
      {status === 'PENDING'
        ? "It can't be approved. Withdraw or reject it, then propose by-laws within the limits."
        : 'The legal limit applies instead, until your institution adopts by-laws within it.'}
    </Alert>
  );
}
