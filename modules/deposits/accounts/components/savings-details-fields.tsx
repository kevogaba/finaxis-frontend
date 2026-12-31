'use client';

import type { Control, FieldValues, Path } from 'react-hook-form';
import { DraftTextField } from '@/modules/members/applications/components/draft-form-parts';
import type { ProductType } from '../../products/deposit-product-contract';
import { ACCOUNT_NAME_MAX, type DetailsFormValues } from '../deposit-account-schemas';

/** What a kind of savings asks for, by its own label and in the order shown. */
export const detailsLabels = (
  type: ProductType,
  currencyCode: string,
): Partial<Record<keyof DetailsFormValues, string>> => ({
  name: 'Name for this account',
  ...(type === 'CHILDREN'
    ? { childName: "Child's name", childBornOn: "Child's date of birth" }
    : {}),
  ...(type === 'TARGET'
    ? { targetAmount: `Amount to reach (${currencyCode})`, targetOn: 'Reach it by' }
    : {}),
});

/** What is particular to a savings account, beyond its product. */
export function SavingsDetailsFields<V extends DetailsFormValues & FieldValues>({
  control,
  type,
  currencyCode,
}: {
  control: Control<V>;
  type: ProductType;
  currencyCode: string;
}) {
  const labels = detailsLabels(type, currencyCode);
  const field = (name: keyof DetailsFormValues) => ({
    control,
    name: name as Path<V>,
    label: labels[name] ?? '',
  });
  return (
    <>
      <DraftTextField
        {...field('name')}
        maxLength={ACCOUNT_NAME_MAX}
        help="Such as School fees. It tells two savings accounts apart. Optional."
      />
      {type === 'CHILDREN' && (
        <>
          <DraftTextField {...field('childName')} required maxLength={ACCOUNT_NAME_MAX} />
          <DraftTextField {...field('childBornOn')} required type="date" />
        </>
      )}
      {type === 'TARGET' && (
        <>
          <DraftTextField
            {...field('targetAmount')}
            maxLength={24}
            help="Leave this and the date blank when the member has no goal yet."
          />
          <DraftTextField {...field('targetOn')} type="date" />
        </>
      )}
    </>
  );
}
