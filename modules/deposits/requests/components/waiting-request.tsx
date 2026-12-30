import Alert from '@mui/material/Alert';
import Link from '@mui/material/Link';
import NextLink from '@/components/navigation/next-link';
import type { DepositFamily } from '../../families';
import type { DepositRequest } from '../deposit-request-contract';
import { REQUEST_WORDS, requestPath } from '../deposit-request-rules';

/** Says that a request about the account waits, and opens it. */
export function WaitingRequest({
  family,
  request,
}: {
  family: DepositFamily;
  request: Pick<DepositRequest, 'id' | 'kind'>;
}) {
  return (
    <Alert severity="info" role="note">
      A request about this account waits for a second person:{' '}
      <Link component={NextLink} href={requestPath(family, request.id)}>
        {REQUEST_WORDS[request.kind].label}
      </Link>
      . Nothing else can be asked until it is decided.
    </Alert>
  );
}
