import Link from '@mui/material/Link';
import NextLink from '@/components/navigation/next-link';
import type { Loan } from '../../loans/loan-contract';
import { loanPath } from '../../loans/loan-rules';
import { offsetLoanText } from '../offset-rules';

/** The loan a request pays: its number, and a link where the reader can open it. Server Component. */
export function OffsetLoan({ reference, loan }: { reference: string; loan: Loan | undefined }) {
  const text = offsetLoanText(reference, loan);
  if (loan === undefined) return text;
  return (
    <Link component={NextLink} href={loanPath(loan.id)}>
      {text}
    </Link>
  );
}
