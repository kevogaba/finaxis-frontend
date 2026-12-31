'use client';

import { HeaderActions } from '@/components/data-display/header-actions';
import { openAccountPath } from '../deposit-account-rules';

/** Leads to the form that opens an account, for one member where the page knows them. */
export function OpenAccountAction({ memberId }: { memberId?: string }) {
  return (
    <HeaderActions
      subject="deposits and savings"
      primary={{ id: 'open', label: 'Open an account', href: openAccountPath(memberId) }}
    />
  );
}
