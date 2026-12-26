'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftPicker,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { stateMemberShares } from '../opening-shares-actions';
import { openingSharesPath } from '../opening-shares-rules';
import { memberSharesSchema, type MemberSharesValues } from '../opening-shares-schemas';

const LABELS = {
  memberNumber: 'Member number',
  productCode: 'Share product',
  amount: 'Amount paid',
  firstPaidOn: 'First paid on',
} as const;

interface MemberSharesFormProps {
  batchId: string;
  /** `null` where the products can't be read: the code is typed instead. */
  products: readonly { code: string; name: string }[] | null;
  moreProducts: boolean;
  contextOrganisationId: string;
}

/** What one member had paid. It replaces what the batch already says for them and the product. */
export function MemberSharesForm({
  batchId,
  products,
  moreProducts,
  contextOrganisationId,
}: MemberSharesFormProps) {
  const only = products?.length === 1 ? products[0]?.code : undefined;
  const form = useForm<MemberSharesValues>({
    resolver: zodResolver(memberSharesSchema) as never,
    defaultValues: { memberNumber: '', productCode: only ?? '', amount: '', firstPaidOn: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: stateMemberShares,
    labels: LABELS,
    sent: { batchId },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Save" cancelHref={openingSharesPath(batchId)}>
      <DraftTextField
        control={control}
        name="memberNumber"
        label={LABELS.memberNumber}
        required
        maxLength={40}
        help="An admitted member who is not leaving."
      />
      {products === null ? (
        <DraftTextField
          control={control}
          name="productCode"
          label={LABELS.productCode}
          required
          maxLength={20}
          help="The product's code, such as ORDINARY."
        />
      ) : (
        <DraftPicker
          control={control}
          name="productCode"
          label={LABELS.productCode}
          required
          options={products.map(({ code, name }) => ({ value: code, label: `${name} (${code})` }))}
          help={
            moreProducts
              ? 'Only the first 100 products are listed. Load a file for any other.'
              : undefined
          }
        />
      )}
      <DraftTextField
        control={control}
        name="amount"
        label={LABELS.amount}
        required
        maxLength={24}
        help="All the member had paid for these shares by the opening date: an amount of money, not a number of shares."
      />
      <DraftTextField
        control={control}
        name="firstPaidOn"
        label={LABELS.firstPaidOn}
        type="date"
        help="Optional. Left blank, the time they have held shares counts from the opening date."
      />
    </DraftForm>
  );
}
