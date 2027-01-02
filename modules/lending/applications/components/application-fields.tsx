'use client';

import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import { useWatch, type Control } from 'react-hook-form';
import {
  DraftCheckbox,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { SECURITY_NOTE } from '../../products/loan-product-rules';
import { instalmentBounds } from '../../products/loan-quote-rules';
import { ACTIVITIES, activityLabel, MARITAL_LABELS } from '../application-rules';
import { MARITAL_STATUSES } from '../application-contract';
import {
  amountHelp,
  PURPOSE_MAX,
  type ApplicationFormValues,
  type BoundsOf,
  type LoanBounds,
} from '../application-schemas';
import { readPaymentEstimate } from '../estimate-action';

/** Every field by its label, one list for each step of a new application and each edit page. */
export const LOAN_LABELS = {
  productId: 'Loan',
  amount: 'Amount',
  instalments: 'Number of payments',
  purpose: 'What the loan is for',
  activity: 'Kind of activity',
  insider: 'On the board or staff, or a relative of one',
  consent: 'The member agrees to a credit check',
} as const;
export const INCOME_LABELS = {
  income: 'Income each month',
  deductions: 'Taken off the pay each month',
  expenses: 'Household costs each month',
  assets: 'Worth of what they own',
  maritalStatus: 'Marital status',
  dependants: 'People who depend on them',
} as const;
export const OTHER_LOANS_LABELS = {
  owesOthers: 'Do they owe money to anybody else?',
  otherLoans: 'Other loans',
} as const;

const YES_NO = [
  { value: 'yes', label: 'Yes' },
  { value: 'no', label: 'No' },
];

interface FieldsProps {
  control: Control<ApplicationFormValues>;
}

export interface LoanOnForm extends LoanBounds {
  /** The product's own version, for an estimate of one payment; `null` where it would mislead. */
  versionId: string | null;
  /** The amount isn't the member's to choose: it is what is left of the loan. */
  amountFixed?: boolean;
  /** Its rules ask for security that nobody can confirm yet, so it can't be approved. */
  cannotBeSecured?: boolean;
}

export function LoanFields({
  control,
  products,
  loanOf,
}: FieldsProps & {
  /** None for a draft, whose product stays. */
  products?: readonly { value: string; label: string }[];
  loanOf: (productId: string) => LoanOnForm | undefined;
}) {
  const [productId, amount, instalments, activity] = useWatch({
    control,
    name: ['productId', 'amount', 'instalments', 'activity'],
  });
  const loan = loanOf(productId);
  const known = ACTIVITIES.some(({ value }) => value === activity);
  return (
    <>
      {products && (
        <DraftSelect
          control={control}
          name="productId"
          label={LOAN_LABELS.productId}
          required
          options={products}
        />
      )}
      {loan?.cannotBeSecured && <Alert severity="warning">{SECURITY_NOTE}</Alert>}
      {!loan?.amountFixed && (
        <DraftTextField
          control={control}
          name="amount"
          label={loan ? `${LOAN_LABELS.amount} (${loan.currencyCode})` : LOAN_LABELS.amount}
          required
          maxLength={24}
          help={loan && amountHelp(loan)}
        />
      )}
      <DraftTextField
        control={control}
        name="instalments"
        label={LOAN_LABELS.instalments}
        required
        maxLength={4}
        help={loan && instalmentBounds(loan.rules)}
      />
      {loan && loan.versionId !== null && (
        <PaymentEstimate
          versionId={loan.versionId}
          amount={amount.trim()}
          instalments={instalments.trim()}
        />
      )}
      <DraftTextField
        control={control}
        name="purpose"
        label={LOAN_LABELS.purpose}
        maxLength={PURPOSE_MAX}
        multiline
        help="Optional now. In the member's own words."
      />
      <DraftSelect
        control={control}
        name="activity"
        label={LOAN_LABELS.activity}
        emptyLabel="Not stated"
        options={
          activity === '' || known
            ? ACTIVITIES
            : [...ACTIVITIES, { value: activity, label: activityLabel(activity) }]
        }
        help="Optional now. What the money will be spent on."
      />
      <DraftSelect
        control={control}
        name="insider"
        label={LOAN_LABELS.insider}
        emptyLabel="Not asked yet"
        options={YES_NO}
        help="Ask the member. Must be answered before this is sent for review."
      />
      <DraftCheckbox control={control} name="consent" label={LOAN_LABELS.consent} />
    </>
  );
}

/** Typing settles before the estimate is asked. */
const SETTLED_MS = 500;

/** About what one payment would be. Says nothing where the product has no such loan. */
function PaymentEstimate({
  versionId,
  amount,
  instalments,
}: {
  versionId: string;
  amount: string;
  instalments: string;
}) {
  const question = [versionId, amount, instalments].join('|');
  const [read, setRead] = useState<{ question: string; text: string | null } | null>(null);
  useEffect(() => {
    if (amount === '' || instalments === '') return;
    let current = true;
    const timer = setTimeout(() => {
      readPaymentEstimate(versionId, amount, instalments).then(
        (text) => {
          if (current) setRead({ question, text });
        },
        () => {
          // Only a help to the officer: the application doesn't need it.
        },
      );
    }, SETTLED_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [question, versionId, amount, instalments]);
  return (
    <div aria-live="polite">
      {read?.question === question && read.text !== null && (
        <Alert severity="info">{`Each payment would be about ${read.text}. The offer has the exact figures.`}</Alert>
      )}
    </div>
  );
}

export function IncomeFields({ control, currencyCode }: FieldsProps & { currencyCode: string }) {
  const money = (name: 'income' | 'deductions' | 'expenses' | 'assets', help: string) => (
    <DraftTextField
      control={control}
      name={name}
      label={`${INCOME_LABELS[name]} (${currencyCode})`}
      maxLength={24}
      help={help}
    />
  );
  return (
    <>
      <Alert severity="info">
        These details are kept encrypted. Each time somebody looks at them, it is recorded.
      </Alert>
      {money('income', 'Before anything is taken off. Some checks fail when it is left blank.')}
      {money('deductions', 'Tax, pension and anything else the employer takes off.')}
      {money('expenses', 'Rent, food, school fees and the like.')}
      {money('assets', 'Land, house, vehicle, livestock: about what they are worth.')}
      <DraftSelect
        control={control}
        name="maritalStatus"
        label={INCOME_LABELS.maritalStatus}
        emptyLabel="Not stated"
        options={MARITAL_STATUSES.map((value) => ({ value, label: MARITAL_LABELS[value] }))}
      />
      <DraftTextField
        control={control}
        name="dependants"
        label={INCOME_LABELS.dependants}
        maxLength={2}
      />
    </>
  );
}

/** What the form knows of each product, for its own checks. */
export const boundsFrom =
  (loanOf: (productId: string) => LoanOnForm | undefined): BoundsOf =>
  (productId) =>
    loanOf(productId);
