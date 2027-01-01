'use client';

import { useMemo, type ReactNode } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch, type Control } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import Typography from '@mui/material/Typography';
import { DescriptionList } from '@/components/data-display/description-list';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { SelectOption } from '@/lib/countries';
import { toWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate } from '@/lib/format';
import {
  DraftCheckbox,
  DraftPicker,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import {
  DraftWizard,
  type DraftStep,
} from '@/modules/members/applications/components/draft-wizard';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { proposeLoanRules } from '../loan-product-actions';
import {
  BASES,
  DAY_COUNTS,
  FREQUENCIES,
  LATE_INTERESTS,
  METHODS,
  PENALTY_BASES,
  PREPAYMENTS,
  type Component,
  type LoanProduct,
} from '../loan-product-contract';
import {
  BASIS_LABELS,
  DAY_COUNT_LABELS,
  FREQUENCY_LABELS,
  LATE_LABELS,
  METHOD_LABELS,
  newRulesPath,
  optionsOf,
  orderLabel,
  PENALTY_BASE_LABELS,
  PREPAYMENT_LABELS,
  productPath,
  ruleItems,
  SECURITY_NOTE,
} from '../loan-product-rules';
import {
  hasDueDay,
  ORDERS,
  rulesFormSchema,
  statedRules,
  type RulesFormValues,
} from '../loan-product-schemas';
import { ChargesField } from './charges-field';

/** What the by-laws say of each check, written under its field. */
export type BylawNotes = Partial<
  Record<'depositMultiple' | 'netPayPercent' | 'tenureMonths' | 'minimumShares', string>
>;

interface LoanRulesFormProps {
  product: Pick<LoanProduct, 'id' | 'currencyCode'>;
  defaults: RulesFormValues;
  mappingSets: readonly SelectOption[];
  /** There are more approved sets than the picker holds. */
  moreMappingSets: boolean;
  policies: readonly SelectOption[];
  morePolicies: boolean;
  bylaws: BylawNotes;
  contextOrganisationId: string;
}

type Labels = DraftStep<RulesFormValues>['labels'];
type FormControl = Control<RulesFormValues>;

const FIRST_100 = ' Only the first 100 are listed.';

/** A new version of a product's whole rules: what isn't changed stays as the approved version has
 * it. */
export function LoanRulesForm(props: LoanRulesFormProps) {
  const { product, defaults, contextOrganisationId } = props;
  const { currencyCode } = product;
  const schema = useMemo(() => rulesFormSchema(currencyCode), [currencyCode]);
  const form = useForm<RulesFormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const steps = useSteps(control, props);
  const state = useDraftForm(form, {
    action: proposeLoanRules,
    labels: Object.assign({}, ...steps.map(({ labels }) => labels)) as Labels,
    sent: { productId: product.id, currencyCode },
    contextOrganisationId,
  });
  return (
    <DraftWizard
      label="Propose rules"
      form={form}
      steps={steps}
      state={state}
      submitLabel="Send for approval"
      cancelHref={productPath(product.id)}
      reloadHref={newRulesPath(product.id)}
    />
  );
}

function useSteps(control: FormControl, props: LoanRulesFormProps): DraftStep<RulesFormValues>[] {
  const { currencyCode } = props.product;
  const [method, frequency, penaltyBasis, guarantors, property, deposits] = useWatch({
    control,
    name: [
      'method',
      'frequency',
      'penaltyBasis',
      'guarantorsCover',
      'propertyCover',
      'depositsCover',
    ],
  });
  return [
    amountStep(control, currencyCode, method),
    repayingStep(control, { bullet: method === 'BULLET', dated: hasDueDay(frequency) }),
    qualifyStep(control, currencyCode, props.bylaws),
    securityStep(control, {
      others: guarantors !== '' || property !== '',
      deposits: deposits !== '',
    }),
    chargesStep(control, currencyCode, penaltyBasis),
    officeStep(control, props),
    {
      label: 'Review',
      helper: 'Check, then send',
      wide: true,
      labels: {},
      content: <ReviewStep control={control} {...props} />,
    },
  ];
}

function amountStep(
  control: FormControl,
  currencyCode: string,
  method: string,
): DraftStep<RulesFormValues> {
  const labels = {
    effectiveFrom: 'Start date',
    amountMin: `Smallest loan (${currencyCode})`,
    amountMax: `Largest loan (${currencyCode})`,
    annualRate: 'Interest a year (%)',
    method: 'Interest is worked out',
    ...(method === 'FLAT' ? {} : { lateInterest: 'When a member pays late' }),
    dayCount: 'Days in a year',
    roundingStep: `Round instalments to (${currencyCode})`,
  };
  return {
    label: 'Amount and interest',
    helper: 'How much, and the rate',
    labels,
    content: (
      <>
        <DraftTextField
          control={control}
          name="effectiveFrom"
          label={labels.effectiveFrom}
          type="date"
          required
          help="The business date or later, within a year."
        />
        <DraftTextField
          control={control}
          name="amountMin"
          label={labels.amountMin}
          required
          maxLength={24}
        />
        <DraftTextField
          control={control}
          name="amountMax"
          label={labels.amountMax}
          required
          maxLength={24}
        />
        <DraftTextField
          control={control}
          name="annualRate"
          label={labels.annualRate}
          required
          maxLength={10}
          help="1% a month is 12% a year."
        />
        <DraftSelect
          control={control}
          name="method"
          label={labels.method}
          required
          options={optionsOf(METHODS, METHOD_LABELS)}
          help={
            method === 'FLAT'
              ? 'The member pays interest on money already paid back, so a flat rate costs about twice what it says.'
              : undefined
          }
        />
        {method !== 'FLAT' && (
          <DraftSelect
            control={control}
            name="lateInterest"
            label="When a member pays late"
            required
            options={optionsOf(LATE_INTERESTS, LATE_LABELS)}
          />
        )}
        <DraftSelect
          control={control}
          name="dayCount"
          label={labels.dayCount}
          required
          options={optionsOf(DAY_COUNTS, DAY_COUNT_LABELS)}
          help="How one day's interest is taken from a rate a year."
        />
        <DraftTextField
          control={control}
          name="roundingStep"
          label={labels.roundingStep}
          required
          maxLength={24}
          help="Enter 1 for whole amounts, or 50 for instalments that end in 50 or 00. The last instalment takes the rest."
        />
      </>
    ),
  };
}

function repayingStep(
  control: FormControl,
  { bullet, dated }: { bullet: boolean; dated: boolean },
): DraftStep<RulesFormValues> {
  const labels = {
    frequency: 'An instalment is due',
    instalmentsMin: 'Fewest instalments',
    instalmentsMax: 'Most instalments',
    ...(dated ? { dueDay: 'Day of the month' } : {}),
    firstInstalmentDays: 'Days before the first instalment, at least',
    ...(bullet
      ? {}
      : {
          principalGrace: 'Instalments before the loan itself is paid back',
          interestGrace: 'Instalments before interest is paid',
        }),
    prepayment: 'When a member repays early',
  };
  return {
    label: 'Repaying',
    helper: 'How often, and for how long',
    labels,
    content: (
      <>
        <DraftSelect
          control={control}
          name="frequency"
          label={labels.frequency}
          required
          options={optionsOf(FREQUENCIES, FREQUENCY_LABELS)}
        />
        <DraftTextField
          control={control}
          name="instalmentsMin"
          label={labels.instalmentsMin}
          required
          maxLength={3}
        />
        <DraftTextField
          control={control}
          name="instalmentsMax"
          label={labels.instalmentsMax}
          required
          maxLength={3}
          help="48 monthly instalments are 4 years. The law may allow less."
        />
        {dated && (
          <DraftTextField
            control={control}
            name="dueDay"
            label="Day of the month"
            maxLength={2}
            help="Optional, such as 5 when salaries come on the 1st. Leave it blank for the day the loan was paid out."
          />
        )}
        <DraftTextField
          control={control}
          name="firstInstalmentDays"
          label={labels.firstInstalmentDays}
          maxLength={2}
          help="Optional. Leave it blank for one period after the loan is paid out."
        />
        {!bullet && (
          <>
            <DraftTextField
              control={control}
              name="principalGrace"
              label="Instalments before the loan itself is paid back"
              maxLength={3}
              help="Optional. The member pays interest only for these."
            />
            <DraftTextField
              control={control}
              name="interestGrace"
              label="Instalments before interest is paid"
              maxLength={3}
              help="Optional. Their interest is added to the first instalment after them."
            />
          </>
        )}
        <DraftSelect
          control={control}
          name="prepayment"
          label={labels.prepayment}
          required
          options={optionsOf(PREPAYMENTS, PREPAYMENT_LABELS)}
        />
      </>
    ),
  };
}

const withBylaw = (help: string, bylaw: string | undefined) => (bylaw ? `${help} ${bylaw}` : help);

function qualifyStep(
  control: FormControl,
  currencyCode: string,
  bylaws: BylawNotes,
): DraftStep<RulesFormValues> {
  const labels = {
    depositMultiple: 'Loan up to this many times the member deposits',
    netPayPercent: 'Net pay left after the instalment, at least (%)',
    tenureMonths: 'Months as a member, at least',
    minimumShares: `Shares held, at least (${currencyCode})`,
    existingLoans: 'Loans already running, at most',
    newMemberMonths: 'Months somebody counts as a new member',
    employerConfirms: 'The employer confirms the job and the pay before the decision',
  };
  return {
    label: 'Who qualifies',
    helper: 'Checks of the member',
    labels,
    content: (
      <>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          Leave a check blank when this product doesn&apos;t make it. The by-laws still apply.
        </Typography>
        <DraftTextField
          control={control}
          name="depositMultiple"
          label={labels.depositMultiple}
          maxLength={6}
          help={withBylaw('Counts every loan the member has.', bylaws.depositMultiple)}
        />
        <DraftTextField
          control={control}
          name="netPayPercent"
          label={labels.netPayPercent}
          maxLength={6}
          help={withBylaw('From the payslip on the application.', bylaws.netPayPercent)}
        />
        <DraftTextField
          control={control}
          name="tenureMonths"
          label={labels.tenureMonths}
          maxLength={3}
          help={withBylaw('From the day the member was admitted.', bylaws.tenureMonths)}
        />
        <DraftTextField
          control={control}
          name="minimumShares"
          label={labels.minimumShares}
          maxLength={24}
          help={withBylaw('Shares paid for.', bylaws.minimumShares)}
        />
        <DraftTextField
          control={control}
          name="existingLoans"
          label={labels.existingLoans}
          maxLength={2}
        />
        <DraftTextField
          control={control}
          name="newMemberMonths"
          label={labels.newMemberMonths}
          maxLength={3}
          help="Optional. Approval rules can send a new member's loan to other people."
        />
        <DraftCheckbox control={control} name="employerConfirms" label={labels.employerConfirms} />
      </>
    ),
  };
}

function securityStep(
  control: FormControl,
  { others, deposits }: { others: boolean; deposits: boolean },
): DraftStep<RulesFormValues> {
  const labels = {
    depositsCover: "The member's own deposits cover (%)",
    guarantorsCover: 'Guarantors cover (%)',
    propertyCover: 'Property covers (%)',
    ...(deposits && !others
      ? { securityChecked: 'Somebody checks the deposits before the decision' }
      : {}),
  };
  return {
    label: 'Security',
    helper: 'What backs the loan',
    labels,
    content: (
      <>
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          How much of the loan each has to cover. Leave one blank when it isn&apos;t asked for.
          Shares can never back a loan.
        </Typography>
        <DraftTextField
          control={control}
          name="depositsCover"
          label={labels.depositsCover}
          maxLength={6}
          help="They are kept back when the offer is accepted, and freed as the loan is repaid."
        />
        <DraftTextField
          control={control}
          name="guarantorsCover"
          label={labels.guarantorsCover}
          maxLength={6}
        />
        <DraftTextField
          control={control}
          name="propertyCover"
          label={labels.propertyCover}
          maxLength={6}
        />
        {others && <Alert severity="warning">{SECURITY_NOTE}</Alert>}
        {deposits && !others && (
          <DraftCheckbox
            control={control}
            name="securityChecked"
            label="Somebody checks the deposits before the decision"
          />
        )}
      </>
    ),
  };
}

const PENALTY_TIMINGS = [
  { value: 'ONCE', label: 'Once' },
  { value: 'MONTHLY', label: 'Every month it stays late' },
];

function chargesStep(
  control: FormControl,
  currencyCode: string,
  penaltyBasis: string,
): DraftStep<RulesFormValues> {
  const isPercent = penaltyBasis === 'PERCENT';
  const valueLabel = isPercent ? 'Penalty (%)' : `Penalty (${currencyCode})`;
  const labels: Labels = {
    charges: 'Charges',
    penaltyBasis: 'Penalty for a late instalment',
    ...(penaltyBasis === ''
      ? {}
      : {
          penaltyValue: valueLabel,
          ...(isPercent ? { penaltyBase: 'Percentage of' } : {}),
          penaltyTiming: 'Charged',
          penaltyGraceDays: 'Days late without a penalty',
          penaltyMaximum: `At most for one instalment (${currencyCode})`,
        }),
    allocationOrder: 'A payment covers',
  };
  return {
    label: 'Charges',
    helper: 'Fees and penalties',
    labels,
    content: (
      <>
        <ChargesField control={control} currencyCode={currencyCode} />
        <DraftSelect
          control={control}
          name="penaltyBasis"
          label="Penalty for a late instalment"
          emptyLabel="None"
          options={optionsOf(BASES, BASIS_LABELS)}
        />
        {penaltyBasis !== '' && (
          <>
            <DraftTextField
              control={control}
              name="penaltyValue"
              label={valueLabel}
              required
              maxLength={24}
            />
            {isPercent && (
              <DraftSelect
                control={control}
                name="penaltyBase"
                label="Percentage of"
                required
                options={PENALTY_BASES.map((value) => ({
                  value,
                  label: PENALTY_BASE_LABELS[value].replace(/^of t/, 'T'),
                }))}
              />
            )}
            <DraftSelect
              control={control}
              name="penaltyTiming"
              label="Charged"
              required
              options={PENALTY_TIMINGS}
            />
            <DraftTextField
              control={control}
              name="penaltyGraceDays"
              label="Days late without a penalty"
              maxLength={3}
            />
            <DraftTextField
              control={control}
              name="penaltyMaximum"
              label={`At most for one instalment (${currencyCode})`}
              maxLength={24}
            />
          </>
        )}
        <OrderField control={control} />
      </>
    ),
  };
}

function OrderField({ control }: { control: FormControl }) {
  const order = useWatch({ control, name: 'allocationOrder' });
  const orders = ORDERS.includes(order) ? ORDERS : [order, ...ORDERS];
  return (
    <DraftSelect
      control={control}
      name="allocationOrder"
      label="A payment covers"
      required
      options={orders.map((value) => {
        const label = orderLabel(value.split(',') as Component[]);
        return { value, label: label.charAt(0).toUpperCase() + label.slice(1) };
      })}
      help="What a payment is used for first when it doesn't cover all that is due."
    />
  );
}

function officeStep(
  control: FormControl,
  {
    mappingSets,
    moreMappingSets,
    policies,
    morePolicies,
  }: Pick<LoanRulesFormProps, 'mappingSets' | 'moreMappingSets' | 'policies' | 'morePolicies'>,
): DraftStep<RulesFormValues> {
  const labels = {
    offerDays: 'Days an offer stands',
    policyId: 'Approval rules',
    mappingSetId: 'Account mapping set',
    authorityReference: "Regulator's approval reference",
    topUpAllowed: 'A running loan can be topped up',
    tranchesAllowed: 'A loan can be paid out in parts',
  };
  return {
    label: 'Offer and accounts',
    helper: 'Who decides, and the books',
    labels,
    content: (
      <>
        <DraftTextField
          control={control}
          name="offerDays"
          label={labels.offerDays}
          required
          maxLength={3}
          help="From 1 to 365. An offer that isn't accepted by then lapses."
        />
        <DraftPicker
          control={control}
          name="policyId"
          label={labels.policyId}
          required
          options={policies}
          help={`Who decides on these loans, by amount.${morePolicies ? FIRST_100 : ''}`}
        />
        <DraftPicker
          control={control}
          name="mappingSetId"
          label={labels.mappingSetId}
          required
          options={mappingSets}
          help={`The accounts that these loans, their interest and charges post to.${
            moreMappingSets ? FIRST_100 : ''
          }`}
        />
        <DraftTextField
          control={control}
          name="authorityReference"
          label={labels.authorityReference}
          maxLength={200}
          help="Optional, unless the law asks for the regulator's approval of a loan product."
        />
        <DraftCheckbox control={control} name="topUpAllowed" label={labels.topUpAllowed} />
        <DraftCheckbox control={control} name="tranchesAllowed" label={labels.tranchesAllowed} />
      </>
    ),
  };
}

/** Everything that is about to be sent, in the wording the approver reads. */
function ReviewStep({
  control,
  product: { currencyCode },
  mappingSets,
  policies,
}: { control: FormControl } & LoanRulesFormProps): ReactNode {
  const typed = useWatch({ control }) as RulesFormValues;
  // The steps before were passed by what the schema makes of the values, without stray spaces.
  const checked = rulesFormSchema(currencyCode).safeParse(typed);
  if (!checked.success) return null;
  const values = checked.data;
  const labelOf = (options: readonly SelectOption[], id: string) =>
    options.find(({ value }) => value === id)?.label ?? '';
  return (
    <DescriptionList
      items={[
        { label: 'Start', value: formatBusinessDate(toWireDate(values.effectiveFrom), 'long') },
        ...ruleItems(statedRules(values), currencyCode, {
          mappingSet: labelOf(mappingSets, values.mappingSetId),
          policy: labelOf(policies, values.policyId),
        }),
      ]}
    />
  );
}
