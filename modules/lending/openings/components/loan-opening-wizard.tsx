'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, type Resolver } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftPicker,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { DraftWizard } from '@/modules/members/applications/components/draft-wizard';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { addOpeningLoan, amendOpeningLoan } from '../loan-opening-actions';
import {
  loanDetailsSchema,
  loanOpeningSchema,
  type LoanDetailsValues,
  type LoanOpeningValues,
} from '../loan-opening-schemas';
import type { OpeningLoanProduct } from '../loan-opening-service';

const BLANK: LoanOpeningValues = {
  memberNumber: '',
  productCode: '',
  oldLoanNumber: '',
  paidOutOn: '',
  originalPrincipal: '',
  principal: '',
  accruedInterest: '',
  fees: '',
  penalties: '',
  principalOverdue: '',
  interestOverdue: '',
  overdueSince: '',
  annualRate: '',
  instalmentsLeft: '',
  nextDueOn: '',
  timesRestructured: '',
  pledgedAmount: '',
};

interface LoanOpeningWizardProps {
  batchId: string;
  currencyCode: string;
  /** The batch's opening date (ISO). */
  openingDate: string;
  /** `null` where the products can't be read: the code is typed instead. */
  products: readonly OpeningLoanProduct[] | null;
  moreProducts: boolean;
  /** A loan that is there already: whose it is, its product and its number stay. */
  editing?: {
    /** What names the line, and the page of the list it was opened from. */
    line: Readonly<Record<'memberId' | 'productId' | 'oldLoanNumber' | 'page' | 'size', string>>;
    values: LoanDetailsValues;
  };
  cancelHref: string;
  contextOrganisationId: string;
}

/** One loan of the old books, in three steps. */
export function LoanOpeningWizard({
  batchId,
  currencyCode,
  openingDate,
  products,
  moreProducts,
  editing,
  cancelHref,
  contextOrganisationId,
}: LoanOpeningWizardProps) {
  const terms = { currencyCode, openingDate };
  const form = useForm<LoanOpeningValues>({
    resolver: zodResolver(
      editing ? loanDetailsSchema(terms) : loanOpeningSchema(terms),
    ) as unknown as Resolver<LoanOpeningValues>,
    defaultValues: {
      ...BLANK,
      productCode: products?.length === 1 ? (products[0]?.code ?? '') : '',
      ...editing?.values,
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const money = (label: string) => `${label} (${currencyCode})`;
  const loan = {
    ...(editing
      ? {}
      : {
          memberNumber: 'Member number',
          productCode: 'Product',
          oldLoanNumber: 'Old loan number',
        }),
    paidOutOn: 'Paid out on',
    originalPrincipal: money('Amount lent'),
  };
  const owed = {
    principal: money('Still owed of the loan'),
    accruedInterest: money('Interest owed'),
    fees: money('Charges owed'),
    penalties: money('Penalties owed'),
    principalOverdue: money('Late part of the loan'),
    interestOverdue: money('Late part of the interest'),
    overdueSince: 'Late since',
  };
  const ahead = {
    annualRate: 'Yearly interest rate (%)',
    instalmentsLeft: 'Payments left',
    nextDueOn: 'Next payment due on',
    timesRestructured: 'Times restructured',
    pledgedAmount: money('Kept back from deposits'),
  };
  const labels = { ...loan, ...owed, ...ahead };
  const state = useDraftForm(form, {
    action: editing ? amendOpeningLoan : addOpeningLoan,
    labels,
    sent: { batchId, ...editing?.line },
    contextOrganisationId,
  });
  const amount = (name: keyof typeof owed | 'originalPrincipal' | 'pledgedAmount') => ({
    control,
    name,
    label: labels[name],
    maxLength: 24,
  });
  return (
    <DraftWizard
      label={editing ? 'Edit loan' : 'Add loan'}
      form={form}
      state={state}
      submitLabel="Save"
      cancelHref={cancelHref}
      steps={[
        {
          label: 'Loan',
          helper: editing
            ? 'When it was paid out, and how much was lent.'
            : 'Whose loan it is, and how much was lent.',
          labels: loan,
          content: (
            <>
              {!editing && (
                <>
                  <DraftTextField
                    control={control}
                    name="memberNumber"
                    label="Member number"
                    required
                    maxLength={40}
                    help="An admitted member who is not leaving."
                  />
                  {products === null ? (
                    <DraftTextField
                      control={control}
                      name="productCode"
                      label="Product"
                      required
                      maxLength={20}
                      help="The loan product's code."
                    />
                  ) : (
                    <DraftPicker
                      control={control}
                      name="productCode"
                      label="Product"
                      required
                      options={products.map(({ code, name }) => ({
                        value: code,
                        label: `${name} (${code})`,
                      }))}
                      help={
                        moreProducts
                          ? 'Only the first 100 products are listed. Load a file for any other.'
                          : 'It needs approved rules.'
                      }
                    />
                  )}
                  <DraftTextField
                    control={control}
                    name="oldLoanNumber"
                    label="Old loan number"
                    required
                    maxLength={60}
                    help="Its number in the old books. The loan keeps it."
                  />
                </>
              )}
              <DraftTextField
                control={control}
                name="paidOutOn"
                label={labels.paidOutOn}
                type="date"
                required
              />
              <DraftTextField {...amount('originalPrincipal')} required />
            </>
          ),
        },
        {
          label: 'What is owed',
          helper: 'As the old books had it on the opening date. Leave blank what there is none of.',
          labels: owed,
          content: (
            <>
              <DraftTextField
                {...amount('principal')}
                required
                help="All that is left of the amount lent, late or not."
              />
              <DraftTextField
                {...amount('accruedInterest')}
                help="Earned by the opening date and not yet paid, late or not."
              />
              <DraftTextField {...amount('fees')} />
              <DraftTextField {...amount('penalties')} />
              <DraftTextField {...amount('principalOverdue')} />
              <DraftTextField {...amount('interestOverdue')} />
              <DraftTextField
                control={control}
                name="overdueSince"
                label={labels.overdueSince}
                type="date"
                help="When the oldest payment that is not fully paid was due. The loan counts as late from this day."
              />
            </>
          ),
        },
        {
          label: 'What comes next',
          helper: 'The payments that were not due yet on the opening date.',
          labels: ahead,
          content: (
            <>
              <DraftTextField
                control={control}
                name="annualRate"
                label={labels.annualRate}
                required
                maxLength={10}
                help="The loan keeps this rate, whatever the product's rules say now."
              />
              <DraftTextField
                control={control}
                name="instalmentsLeft"
                label={labels.instalmentsLeft}
                required
                maxLength={3}
                help="Enter 0 when the last payment was due by the opening date."
              />
              <DraftTextField
                control={control}
                name="nextDueOn"
                label={labels.nextDueOn}
                type="date"
                help="After the opening date. Leave blank when no payments are left."
              />
              <DraftTextField
                control={control}
                name="timesRestructured"
                label={labels.timesRestructured}
                maxLength={2}
                help="Optional. How often it was given new terms."
              />
              <DraftTextField
                {...amount('pledgedAmount')}
                help="Optional. What the member can't take from their own deposits while they owe this."
              />
            </>
          ),
        },
      ]}
    />
  );
}
