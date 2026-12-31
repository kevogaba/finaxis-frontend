'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { familyInfo, type DepositFamily } from '../../families';
import { createDepositProduct } from '../deposit-product-actions';
import {
  CODE_MAX,
  NAME_MAX,
  productFormSchema,
  type ProductFormValues,
} from '../deposit-product-schemas';

/** What each kind of savings is for, so the choice needs no manual. */
const TYPE_OPTIONS = [
  { value: 'ORDINARY', label: 'Ordinary: money in and out at any time' },
  { value: 'TARGET', label: 'Target: saving up for something' },
  { value: 'CHILDREN', label: "Children's: a parent saves for a child" },
  { value: 'HOLIDAY', label: 'Holiday: taken out in some months only' },
  { value: 'FIXED', label: 'Fixed deposit: one amount for some months' },
  { value: 'CALL', label: 'Call deposit: one amount, paid back after notice' },
];

/** What never changes afterwards, which the page says above the form. */
export function DepositProductForm({
  family,
  contextOrganisationId,
}: {
  family: DepositFamily;
  contextOrganisationId: string;
}) {
  const schema = useMemo(() => productFormSchema(family), [family]);
  const savings = family === 'savings';
  const form = useForm<ProductFormValues>({
    resolver: zodResolver(schema) as never,
    defaultValues: { name: '', code: '', productType: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: createDepositProduct,
    labels: { name: 'Name', code: 'Code', ...(savings ? { productType: 'Kind of savings' } : {}) },
    sent: { family },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Create product"
      cancelHref={familyInfo(family).productsPath}
    >
      <DraftTextField
        control={control}
        name="name"
        label="Name"
        required
        maxLength={NAME_MAX}
        help="As members know it."
      />
      <DraftTextField
        control={control}
        name="code"
        label="Code"
        required
        maxLength={CODE_MAX}
        help={`Capital letters, digits and _, such as ${savings ? 'HOLIDAY' : 'DEPOSITS'}.`}
      />
      {savings && (
        <DraftSelect
          control={control}
          name="productType"
          label="Kind of savings"
          required
          options={TYPE_OPTIONS}
        />
      )}
    </DraftForm>
  );
}
