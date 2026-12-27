'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { createShareProduct } from '../share-product-actions';
import { PRODUCTS_PATH } from '../share-product-rules';
import { CODE_MAX, NAME_MAX, productFormSchema } from '../share-product-schemas';

interface Values {
  name: string;
  code: string;
  shareClass: string;
}

const LABELS = { name: 'Name', code: 'Code', shareClass: 'Type' } as const;

/** Three things that never change afterwards, which the page says above the form. */
export function ShareProductForm({ contextOrganisationId }: { contextOrganisationId: string }) {
  const form = useForm<Values>({
    resolver: zodResolver(productFormSchema) as never,
    defaultValues: { name: '', code: '', shareClass: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: createShareProduct,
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
      />
      <DraftTextField
        control={control}
        name="code"
        label={LABELS.code}
        required
        maxLength={CODE_MAX}
        help="Capital letters, digits and _, such as ORDINARY."
      />
      <DraftSelect
        control={control}
        name="shareClass"
        label={LABELS.shareClass}
        required
        options={[
          { value: 'COMPULSORY', label: 'Compulsory: every member must hold some' },
          { value: 'VOLUNTARY', label: 'Voluntary: a member chooses to hold them' },
        ]}
      />
    </DraftForm>
  );
}
