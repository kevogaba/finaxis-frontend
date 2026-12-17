import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';

interface DecidedElsewhereCardProps {
  /** The holder may approve chart accounts (`gl_account.approve`). */
  accounts: boolean;
  /** The holder may close fiscal periods (`fiscal_period.close`). */
  periods: boolean;
}

/**
 * Points to the pages where the other two kinds are decided (R13): the approvals list cannot show
 * them, since the API lists neither by status tenant-wide (AG-2, AG-3). Renders nothing when the
 * holder has neither.
 */
export function DecidedElsewhereCard({ accounts, periods }: DecidedElsewhereCardProps) {
  if (!accounts && !periods) return null;
  return (
    <SectionCard title="Decided elsewhere">
      <Box sx={{ display: 'grid', gap: 3, p: 4 }}>
        {accounts && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 3 }}>
            <Typography variant="body2" sx={{ color: 'text.secondary', flex: '1 1 320px' }}>
              Accounts waiting for approval show their status in the chart of accounts.
            </Typography>
            <Button component={NextLink} href="/accounting/accounts" variant="outlined">
              Open the chart of accounts
            </Button>
          </Box>
        )}
        {periods && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 3 }}>
            <Typography variant="body2" sx={{ color: 'text.secondary', flex: '1 1 320px' }}>
              Period close requests are decided on each period&apos;s record.
            </Typography>
            <Button component={NextLink} href="/accounting/fiscal" variant="outlined">
              Open the fiscal calendar
            </Button>
          </Box>
        )}
      </Box>
    </SectionCard>
  );
}
