'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import { useUnsavedChangesGuard } from '@/components/navigation/unsaved-changes';
import { decidePath } from '../application-rules';
import { amountToCheckProblem } from '../decision-rules';

/** The amount that the checks and the decision below are about. Less may be agreed to, never more. */
export function AmountToCheck({
  applicationId,
  amount,
  now,
  currencyCode,
}: {
  applicationId: string;
  amount: string;
  /** What is on the table: the most that can be agreed to. */
  now: string;
  currencyCode: string;
}) {
  const router = useRouter();
  const { guard } = useUnsavedChangesGuard();
  const [value, setValue] = useState(amount);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const typed = value.trim();
        const found = amountToCheckProblem(typed, now);
        setProblem(found);
        if (found !== null) return;
        guard(() => {
          startTransition(() => {
            router.push(`${decidePath(applicationId)}?amount=${typed}`, { scroll: false });
          });
        });
      }}
      sx={{ p: 4.5, display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 3 }}
    >
      <TextField
        label={`Amount to check (${currencyCode})`}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
        }}
        error={problem !== null}
        helperText={problem ?? 'You can agree to less than this, never to more.'}
        slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 24, autoComplete: 'off' } }}
        sx={{ flex: '0 1 320px' }}
      />
      <Button type="submit" variant="outlined" disabled={pending} sx={{ minHeight: 44 }}>
        {pending ? 'Checking…' : 'Check again'}
      </Button>
    </Box>
  );
}
