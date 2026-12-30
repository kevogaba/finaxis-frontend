'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch, type Resolver } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { DraftTextField } from '@/modules/members/applications/components/draft-form-parts';
import { DraftWizard } from '@/modules/members/applications/components/draft-wizard';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { addSavingsAccount } from '../deposit-opening-actions';
import { openingDepositsPath, termKindOf } from '../deposit-opening-rules';
import { savingsOpeningSchema, type SavingsOpeningValues } from '../deposit-opening-schemas';
import { ACCOUNT_LABELS, OpeningAccountFields, type ProductChoice } from './opening-account-fields';
import { savingsLabels, SavingsOpeningFields } from './savings-opening-fields';

interface SavingsOpeningWizardProps extends ProductChoice {
  batchId: string;
  currencyCode: string;
  /** The batch's opening date (ISO). */
  openingDate: string;
  contextOrganisationId: string;
}

/** One savings account of the old books. What the second step asks follows the product. */
export function SavingsOpeningWizard({
  batchId,
  currencyCode,
  openingDate,
  products,
  moreProducts,
  contextOrganisationId,
}: SavingsOpeningWizardProps) {
  const termOf = (code: string) =>
    termKindOf(products?.find((product) => product.code === code)?.type);
  const resolver: Resolver<SavingsOpeningValues> = (values, context, settings) =>
    (
      zodResolver(
        savingsOpeningSchema({ currencyCode, openingDate, term: termOf(values.productCode) }),
      ) as unknown as Resolver<SavingsOpeningValues>
    )(values, context, settings);
  const form = useForm<SavingsOpeningValues>({
    resolver,
    defaultValues: {
      memberNumber: '',
      productCode: products?.length === 1 ? (products[0]?.code ?? '') : '',
      oldAccountNumber: '',
      amount: '',
      lastActivityOn: '',
      accruedInterest: '',
      ratePercent: '',
      placedOn: '',
      maturesOn: '',
      instruction: '',
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const term = termOf(useWatch({ control, name: 'productCode' }));
  const account = {
    ...ACCOUNT_LABELS,
    oldAccountNumber: 'Old account number',
    amount: `Balance (${currencyCode})`,
  };
  const details = savingsLabels(term);
  const state = useDraftForm(form, {
    action: addSavingsAccount,
    labels: { ...account, ...details },
    sent: { batchId },
    contextOrganisationId,
  });
  return (
    <DraftWizard
      label="Add savings account"
      form={form}
      state={state}
      submitLabel="Save"
      cancelHref={openingDepositsPath('savings', batchId)}
      steps={[
        {
          label: 'Account',
          helper: 'Whose account it is, and what it held on the opening date.',
          labels: account,
          content: (
            <>
              <OpeningAccountFields
                control={control}
                products={products}
                moreProducts={moreProducts}
              />
              <DraftTextField
                control={control}
                name="oldAccountNumber"
                label={account.oldAccountNumber}
                required
                maxLength={60}
                help="Its number in the old books. The new account keeps a note of it."
              />
              <DraftTextField
                control={control}
                name="amount"
                label={account.amount}
                required
                maxLength={24}
              />
            </>
          ),
        },
        {
          label: 'Details',
          helper:
            term === 'NONE'
              ? 'Both can be left blank.'
              : 'What the member was promised, and how far it had come.',
          labels: details,
          content: <SavingsOpeningFields control={control} term={term} />,
        },
      ]}
    />
  );
}
