'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Button from '@mui/material/Button';

/** Reads the person's permissions again, which someone may have assigned meanwhile. */
export function CheckAgainButton() {
  const router = useRouter();
  const [checking, startTransition] = useTransition();
  return (
    <Button
      variant="contained"
      loading={checking}
      onClick={() => {
        startTransition(() => {
          router.refresh();
        });
      }}
    >
      Check again
    </Button>
  );
}
