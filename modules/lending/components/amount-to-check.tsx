'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import { useUnsavedChangesGuard } from '@/components/navigation/unsaved-changes';
import { partProblem } from '../agreements/agreement-rules';
import { amountToCheckProblem } from '../applications/decision-rules';

const CHECKS = {
  asked: {
    label: 'Amount to check',
    help: 'You can agree to less than this, never to more.',
    problemOf: amountToCheckProblem,
  },
  left: {
    label: 'Amount to pay out now',
    help: 'Less than all that is left pays out a part. The next part is paid from this application later.',
    problemOf: partProblem,
  },
} as const;

/** The amount that the rest of the page is about, which the address then holds. It may be less than
 * `most`, never more. */
export function AmountToCheck({
  path,
  of,
  amount,
  most,
  currencyCode,
}: {
  /** The page itself. */
  path: string;
  /** What the amount is a part of: what was asked for, or what is left to pay out. */
  of: keyof typeof CHECKS;
  amount: string;
  most: string;
  currencyCode: string;
}) {
  const { label, help, problemOf } = CHECKS[of];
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
        const found = problemOf(typed, most);
        setProblem(found);
        if (found !== null) return;
        guard(() => {
          startTransition(() => {
            router.push(`${path}?amount=${typed}`, { scroll: false });
          });
        });
      }}
      sx={{ p: 4.5, display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 3 }}
    >
      <TextField
        label={`${label} (${currencyCode})`}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
        }}
        error={problem !== null}
        helperText={problem ?? help}
        slotProps={{ htmlInput: { inputMode: 'decimal', maxLength: 24, autoComplete: 'off' } }}
        sx={{ flex: '0 1 320px' }}
      />
      <Button type="submit" variant="outlined" disabled={pending} sx={{ minHeight: 44 }}>
        {pending ? 'Checking…' : 'Check again'}
      </Button>
    </Box>
  );
}
