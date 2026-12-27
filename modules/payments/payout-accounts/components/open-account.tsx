'use client';

import { useState, useTransition } from 'react';
import { unstable_rethrow } from 'next/navigation';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import { DescriptionList } from '@/components/data-display/description-list';
import { openPayoutAccount } from '../payout-account-actions';
import type { PayoutAccountChannel } from '../payout-account-contract';

type Opened = Awaited<ReturnType<typeof openPayoutAccount>>;

/** A proposal in full, once somebody asks: the platform records who opened it. */
export function OpenAccount({
  memberId,
  accountId,
  channel,
}: {
  memberId: string;
  accountId: string;
  channel: PayoutAccountChannel;
}) {
  const [opened, setOpened] = useState<Opened | null>(null);
  const [pending, startTransition] = useTransition();
  if (opened && 'details' in opened) {
    const { holderName, account, bankCode, branchCode } = opened.details;
    return (
      <Box role="status">
        <DescriptionList
          items={[
            { label: 'Name on the account', value: holderName },
            { label: channel === 'BANK' ? 'Account number' : 'Phone number', value: account },
            ...(channel === 'BANK'
              ? [
                  { label: 'Bank code', value: bankCode ?? 'Not recorded' },
                  { label: 'Branch code', value: branchCode ?? 'Not recorded' },
                ]
              : []),
          ]}
        />
      </Box>
    );
  }
  return (
    <Box sx={{ p: 4.5, display: 'grid', gap: 3, justifyItems: 'start' }}>
      {opened && <Alert severity="error">{opened.problem}</Alert>}
      <Button
        variant="outlined"
        loading={pending}
        onClick={() => {
          startTransition(async () => {
            try {
              setOpened(await openPayoutAccount({ memberId, accountId }));
            } catch (error) {
              unstable_rethrow(error);
              setOpened({ problem: "The account couldn't be opened. Try again." });
            }
          });
        }}
      >
        Show the whole account
      </Button>
    </Box>
  );
}
