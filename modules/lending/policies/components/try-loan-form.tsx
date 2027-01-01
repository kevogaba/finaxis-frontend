'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import {
  useListNavigation,
  useListNavigationPending,
} from '@/components/data-display/use-list-navigation';
import { DraftTextField } from '@/modules/members/applications/components/draft-form-parts';
import { KIND_LABELS } from '../policy-rules';
import { tryFormSchema, type TryFormValues } from '../policy-schemas';
import { FlagsField } from './flags-field';

/** Which stages one loan would go through. It saves nothing: the question is the page's address. */
export function TryLoanForm({
  defaults,
  currencyCode,
}: {
  defaults: TryFormValues;
  currencyCode: string;
}) {
  const navigate = useListNavigation();
  const pending = useListNavigationPending();
  const { control, handleSubmit } = useForm<TryFormValues>({
    resolver: zodResolver(tryFormSchema(currencyCode)),
    defaultValues: defaults,
  });
  const submit = handleSubmit(({ amount, kinds }) => {
    navigate((params) => {
      params.set('amount', amount);
      if (kinds.length === 0) params.delete('kind');
      else params.set('kind', kinds.join(','));
    });
  });
  return (
    <Box
      component="form"
      noValidate
      aria-label="Loan to try"
      onSubmit={(event) => {
        void submit(event);
      }}
      sx={{
        p: 4,
        display: 'grid',
        gap: 3,
        alignItems: 'start',
        gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' },
      }}
    >
      <DraftTextField
        control={control}
        name="amount"
        label={`Amount (${currencyCode})`}
        required
        maxLength={24}
        help="The loan, with any charge added to it."
      />
      <FlagsField
        control={control}
        name="kinds"
        legend="What is special about it"
        labels={KIND_LABELS}
        help="Some stages are for these loans only. Tick all that apply, or none."
      />
      <Box>
        <Button type="submit" variant="outlined" loading={pending}>
          Show the stages
        </Button>
      </Box>
    </Box>
  );
}
