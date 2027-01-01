'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import NextLink from '@/components/navigation/next-link';
import { ChoiceField, type Choice } from '../../components/form-fields';
import { loanPath } from '../../loans/loan-rules';
import { changeFormPath, changeKindOf } from '../change-rules';

const schema = z.object({
  kind: z.string().refine((value) => changeKindOf(value) !== null, 'Choose what they need.'),
});

/** What the member needs, which decides the application to write. Nothing is changed here, so leaving it
 * holds nobody back. */
export function ChooseChangeForm({
  loanId,
  choices,
}: {
  loanId: string;
  choices: readonly Choice[];
}) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const form = useForm({ resolver: zodResolver(schema), defaultValues: { kind: '' } });
  return (
    <Box
      component="form"
      method="post"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit(({ kind }) => {
          const chosen = changeKindOf(kind);
          if (chosen === null) return;
          setLeaving(true);
          router.push(changeFormPath(loanId, chosen));
        })();
      }}
      sx={{ p: 4.5, maxWidth: 640, display: 'grid', gap: 4 }}
    >
      <ChoiceField
        control={form.control}
        name="kind"
        label="What does the member need?"
        choices={choices}
      />
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={loanPath(loanId)} variant="outlined">
          Cancel
        </Button>
        <Button type="submit" variant="contained" loading={leaving}>
          Continue
        </Button>
      </Box>
    </Box>
  );
}
