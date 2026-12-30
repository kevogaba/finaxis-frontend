import Alert from '@mui/material/Alert';
import NextLink from '@/components/navigation/next-link';

/** Said while payments can still be taken without a receipt: the platform then refuses every rule. */
export function ReceiptsNeeded() {
  return (
    <Alert severity="info">
      A product&apos;s rules can be proposed only once every payment goes through a receipt. That is
      turned on in Settings and can&apos;t be turned off again.{' '}
      <NextLink href="/admin/settings/payments">Open the payment settings</NextLink>
    </Alert>
  );
}
