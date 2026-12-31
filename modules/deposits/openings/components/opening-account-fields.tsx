'use client';

import type { Control, FieldValues, Path } from 'react-hook-form';
import {
  DraftPicker,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import type { OpeningProduct } from '../deposit-opening-service';

export const ACCOUNT_LABELS = { memberNumber: 'Member number', productCode: 'Product' } as const;

/** What the forms know of the products. `products` is `null` where they can't be read: the code is
 * typed instead. */
export interface ProductChoice {
  products: readonly OpeningProduct[] | null;
  moreProducts: boolean;
}

/** Whose account it is, and of which product. */
export function OpeningAccountFields<
  V extends { memberNumber: string; productCode: string } & FieldValues,
>({ control, products, moreProducts }: ProductChoice & { control: Control<V> }) {
  const product = {
    control,
    name: 'productCode' as Path<V>,
    label: ACCOUNT_LABELS.productCode,
    required: true,
  };
  return (
    <>
      <DraftTextField
        control={control}
        name={'memberNumber' as Path<V>}
        label={ACCOUNT_LABELS.memberNumber}
        required
        maxLength={40}
        help="An admitted member who is not leaving."
      />
      {products === null ? (
        <DraftTextField {...product} maxLength={20} help="The product's code." />
      ) : (
        <DraftPicker
          {...product}
          options={products.map(({ code, name }) => ({ value: code, label: `${name} (${code})` }))}
          help={
            moreProducts
              ? 'Only the first 100 products are listed. Load a file for any other.'
              : undefined
          }
        />
      )}
    </>
  );
}
