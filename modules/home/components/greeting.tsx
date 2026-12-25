import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { load } from '@/lib/api/load';
import { formatBusinessDate } from '@/lib/format';
import { getBusinessDate } from '@/modules/administration/business-date/business-date-service';

/** The first word of the person's name. Without a stored name it is only "Welcome", never an email. */
export function welcome(fullName: string | null | undefined): string {
  const first = fullName?.trim().split(/\s+/)[0];
  return first ? `Welcome, ${first}` : 'Welcome';
}

/** Whom Home greets, and where they work. Never their roles: a person can hold several. */
export function Greeting({
  fullName,
  organisationName,
  branchName,
  children,
}: {
  fullName: string | null | undefined;
  organisationName: string;
  /** `null`: All branches. */
  branchName: string | null;
  children?: ReactNode;
}) {
  return (
    <Box sx={{ display: 'grid', gap: 1.5, overflowWrap: 'anywhere' }}>
      <Typography component="h1" variant="h1">
        {welcome(fullName)}
      </Typography>
      <Typography>
        {branchName === null ? (
          <>
            You&apos;re working across <strong>all branches</strong> of{' '}
          </>
        ) : (
          <>
            You&apos;re working in <strong>{branchName}</strong> at{' '}
          </>
        )}
        <strong>{organisationName}</strong>.
      </Typography>
      {children}
    </Box>
  );
}

/** For a holder of `business_date.view`. A failed read leaves the line out. */
export async function BusinessDay() {
  const current = await load(getBusinessDate());
  if (!current.ok) return null;
  return (
    <Typography variant="body2" sx={{ color: 'text.secondary' }}>
      Business day: <strong>{formatBusinessDate(current.value.date, 'long')}</strong>,{' '}
      {current.value.status.toLowerCase()}
    </Typography>
  );
}
