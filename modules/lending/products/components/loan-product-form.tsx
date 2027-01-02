'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { createLoanProduct } from '../loan-product-actions';
import { PRODUCTS_PATH } from '../loan-product-rules';
import {
  CODE_MAX,
  NAME_MAX,
  productFormSchema,
  type ProductFormValues,
} from '../loan-product-schemas';

const LABELS = { name: 'Name', code: 'Code' };

/** What never changes afterwards, which the page says above the form. */
export function LoanProductForm({ contextOrganisationId }: { contextOrganisationId: string }) {
  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: { name: '', code: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: createLoanProduct,
    labels: LABELS,
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Create product" cancelHref={PRODUCTS_PATH}>
      <DraftTextField
        control={control}
        name="name"
        label={LABELS.name}
        required
        maxLength={NAME_MAX}
        help="As members know it."
      />
      <DraftTextField
        control={control}
        name="code"
        label={LABELS.code}
        required
        maxLength={CODE_MAX}
        help="Capital letters, digits and _, such as SCHOOL. It becomes part of every loan's number."
      />
    </DraftForm>
  );
}
