import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import NextLink from '@/components/navigation/next-link';

/** The two ways a payment comes in: cash at the reader's till, or money already in an account. Each
 * is left out where they may not take it. */
export function TakeMoneyButtons({
  cashHref,
  receiveHref,
}: {
  cashHref: string | null;
  receiveHref: string | null;
}) {
  if (cashHref === null && receiveHref === null) return null;
  return (
    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
      {cashHref !== null && (
        <Button component={NextLink} href={cashHref} variant="outlined" size="small">
          Take cash
        </Button>
      )}
      {receiveHref !== null && (
        <Button component={NextLink} href={receiveHref} variant="outlined" size="small">
          Record money received
        </Button>
      )}
    </Box>
  );
}
