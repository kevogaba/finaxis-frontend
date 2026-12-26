import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import type { AdmissionFee } from '../fee-contract';
import { feeSummary, feeWarning } from '../fee-rules';

/** The entrance fee's line on a member's Overview, with its journal for a reader who may open it. */
export function EntranceFee({ fee, opensJournal }: { fee: AdmissionFee; opensJournal: boolean }) {
  const warning = feeWarning(fee);
  return (
    <Box>
      {feeSummary(fee)}
      {fee.journal && (
        <>
          {' '}
          {opensJournal ? (
            <Link component={NextLink} href={`/accounting/journals/${fee.journal.id}`}>
              {fee.journal.reference}
            </Link>
          ) : (
            fee.journal.reference
          )}
        </>
      )}
      {warning && (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          {warning}
        </Typography>
      )}
    </Box>
  );
}
