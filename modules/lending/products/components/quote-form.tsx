'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import {
  useListNavigation,
  useListNavigationPending,
} from '@/components/data-display/use-list-navigation';
import type { SelectOption } from '@/lib/countries';
import {
  DraftPicker,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { quoteFormSchema, type QuoteFormValues } from '../loan-quote-schema';

interface QuoteFormProps {
  products: readonly SelectOption[];
  moreProducts: boolean;
  defaults: QuoteFormValues;
  currencyCode: string;
  /** What the product in the address lends, or why it has no such loan. */
  notes: Partial<Record<'amount' | 'instalments' | 'startsOn', string>>;
  refused: { field: 'amount' | 'instalments' | 'startsOn'; message: string } | null;
}

/** What a loan would be. It saves nothing: the question is the page's address, so Back returns to the
 * one before, and there is nothing to lose by leaving. */
export function QuoteForm({
  products,
  moreProducts,
  defaults,
  currencyCode,
  notes,
  refused,
}: QuoteFormProps) {
  const navigate = useListNavigation();
  const pending = useListNavigationPending();
  const { control, handleSubmit } = useForm<QuoteFormValues>({
    resolver: zodResolver(quoteFormSchema(currencyCode)),
    defaultValues: defaults,
    errors: refused ? { [refused.field]: { type: 'server', message: refused.message } } : {},
  });
  // The bounds are the last product's until another is worked out.
  const sameProduct = useWatch({ control, name: 'product' }) === defaults.product;
  const note = (field: keyof QuoteFormProps['notes']) => (sameProduct ? notes[field] : undefined);
  const submit = handleSubmit((values) => {
    navigate((params) => {
      params.set('product', values.product);
      params.set('amount', values.amount);
      params.set('instalments', values.instalments);
      if (values.startsOn === '') params.delete('starts_on');
      else params.set('starts_on', values.startsOn);
    });
  });
  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event) => {
        void submit(event);
      }}
      aria-label="Loan to work out"
      sx={{ p: 4, display: 'grid', gap: 3 }}
    >
      <Box
        sx={{
          display: 'grid',
          gap: 3,
          alignItems: 'start',
          gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: '2fr 1fr 1fr 1fr' },
        }}
      >
        <DraftPicker
          control={control}
          name="product"
          label="Product"
          required
          options={products}
          help={`Those on offer today.${moreProducts ? ' Only the first 100 products are here.' : ''}`}
        />
        <DraftTextField
          control={control}
          name="amount"
          label={`Amount (${currencyCode})`}
          required
          maxLength={24}
          help={note('amount') ?? ' '}
        />
        <DraftTextField
          control={control}
          name="instalments"
          label="Instalments"
          required
          maxLength={3}
          help={note('instalments') ?? ' '}
        />
        <DraftTextField
          control={control}
          name="startsOn"
          label="Paid out on"
          type="date"
          help="Optional. Blank is the business date."
        />
      </Box>
      <Box>
        <Button type="submit" variant="contained" loading={pending}>
          Work it out
        </Button>
      </Box>
    </Box>
  );
}
