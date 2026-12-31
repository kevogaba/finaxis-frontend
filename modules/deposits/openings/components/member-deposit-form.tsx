'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { addMemberDeposit } from '../deposit-opening-actions';
import { openingDepositsPath } from '../deposit-opening-rules';
import { bosaOpeningSchema, type BosaOpeningValues } from '../deposit-opening-schemas';
import { ACCOUNT_LABELS, OpeningAccountFields, type ProductChoice } from './opening-account-fields';

interface MemberDepositFormProps extends ProductChoice {
  batchId: string;
  currencyCode: string;
  contextOrganisationId: string;
}

/** What one member's deposits held. It replaces what the batch already says for them. */
export function MemberDepositForm({
  batchId,
  currencyCode,
  products,
  moreProducts,
  contextOrganisationId,
}: MemberDepositFormProps) {
  const labels = {
    ...ACCOUNT_LABELS,
    amount: `Balance (${currencyCode})`,
    monthlyAmount: `Monthly amount (${currencyCode})`,
  };
  const form = useForm<BosaOpeningValues>({
    resolver: zodResolver(
      bosaOpeningSchema({ currencyCode, openingDate: null, term: 'NONE' }),
    ) as never,
    defaultValues: {
      memberNumber: '',
      productCode: products?.length === 1 ? (products[0]?.code ?? '') : '',
      amount: '',
      monthlyAmount: '',
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: addMemberDeposit,
    labels,
    sent: { batchId },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Save" cancelHref={openingDepositsPath('bosa', batchId)}>
      <OpeningAccountFields control={control} products={products} moreProducts={moreProducts} />
      <DraftTextField
        control={control}
        name="amount"
        label={labels.amount}
        required
        maxLength={24}
        help="All the member's deposits on the opening date."
      />
      <DraftTextField
        control={control}
        name="monthlyAmount"
        label={labels.monthlyAmount}
        maxLength={24}
        help="Optional. What they agreed to pay each month. It counts from the month that starts after the opening date."
      />
    </DraftForm>
  );
}
