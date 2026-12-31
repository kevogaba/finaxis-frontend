'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch, type Control } from 'react-hook-form';
import Typography from '@mui/material/Typography';
import { DescriptionList } from '@/components/data-display/description-list';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { SelectOption } from '@/lib/countries';
import { toWireDate } from '@/lib/accounting/wire-date';
import { formatBusinessDate } from '@/lib/format';
import {
  DraftForm,
  DraftPicker,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import {
  DraftWizard,
  type DraftStep,
} from '@/modules/members/applications/components/draft-wizard';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import type { DepositFamily } from '../../families';
import { proposeProductRules } from '../deposit-product-actions';
import {
  DAY_COUNTS,
  TIER_METHODS,
  type DepositProduct,
  type ProductType,
} from '../deposit-product-contract';
import {
  DAY_COUNT_LABELS,
  isTerm,
  METHOD_LABELS,
  MONTH_NAMES,
  newRulesPath,
  PAYMENT_LABELS,
  productPath,
  ruleItems,
} from '../deposit-product-rules';
import {
  PAYMENT_CHOICES,
  rulesFormSchema,
  statedRules,
  type RulesFormValues,
} from '../deposit-product-schemas';
import { RateSteps } from './rate-steps';

interface ProductRulesFormProps {
  family: DepositFamily;
  product: Pick<DepositProduct, 'id' | 'type' | 'currencyCode'>;
  defaults: RulesFormValues;
  mappingSets: readonly SelectOption[];
  /** There are more approved sets than the picker holds. */
  moreMappingSets: boolean;
  contextOrganisationId: string;
}

const START_LABELS = {
  effectiveFrom: 'Start date',
  dayCount: 'Days in a year',
  mappingSetId: 'Account mapping set',
} as const;
const optionsOf = <T extends string>(values: readonly T[], labels: Record<T, string>) =>
  values.map((value) => ({ value, label: labels[value] }));
const MONTHS = MONTH_NAMES.map((label, index) => ({ value: String(index + 1), label }));

function StartFields({
  control,
  mappingSets,
  moreMappingSets,
}: {
  control: Control<RulesFormValues>;
} & Pick<ProductRulesFormProps, 'mappingSets' | 'moreMappingSets'>) {
  return (
    <>
      <DraftTextField
        control={control}
        name="effectiveFrom"
        label={START_LABELS.effectiveFrom}
        type="date"
        required
        help="The business date or later, within a year."
      />
      <DraftSelect
        control={control}
        name="dayCount"
        label={START_LABELS.dayCount}
        required
        options={optionsOf(DAY_COUNTS, DAY_COUNT_LABELS)}
        help="How one day's interest is taken from a rate a year."
      />
      <DraftPicker
        control={control}
        name="mappingSetId"
        label={START_LABELS.mappingSetId}
        required
        options={mappingSets}
        help={`The accounts that this product's money, interest and charges post to.${
          moreMappingSets ? ' Only the first 100 approved sets are listed.' : ''
        }`}
      />
    </>
  );
}

function EarningField({
  control,
  currencyCode,
}: {
  control: Control<RulesFormValues>;
  currencyCode: string;
}) {
  return (
    <DraftTextField
      control={control}
      name="minimumInterestBalance"
      label={`Lowest balance that earns (${currencyCode})`}
      maxLength={24}
      help="Optional. Leave it blank when any balance earns."
    />
  );
}

/** A new version of a product's whole rules: what isn't changed stays as the approved version has
 * it. */
export function ProductRulesForm(props: ProductRulesFormProps) {
  const { family, product, defaults, contextOrganisationId } = props;
  const { type, currencyCode } = product;
  const schema = useMemo(() => rulesFormSchema(type, currencyCode), [type, currencyCode]);
  const form = useForm<RulesFormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const steps = useSteps(control, props);
  const state = useDraftForm(form, {
    action: proposeProductRules,
    labels: Object.assign({}, ...steps.map(({ labels }) => labels)) as (typeof steps)[0]['labels'],
    sent: { family, productId: product.id, productType: type, currencyCode },
    contextOrganisationId,
  });
  const frame = {
    state,
    submitLabel: 'Send for approval',
    cancelHref: productPath(family, product.id),
    reloadHref: newRulesPath(family, product.id),
  };
  if (type === 'MEMBER_DEPOSIT') return <DraftForm {...frame}>{steps[0]?.content}</DraftForm>;
  return <DraftWizard label="Propose rules" form={form} steps={steps} {...frame} />;
}

function useSteps(
  control: Control<RulesFormValues>,
  { product: { type, currencyCode }, mappingSets, moreMappingSets }: ProductRulesFormProps,
): DraftStep<RulesFormValues>[] {
  const [payment, tiers] = useWatch({ control, name: ['interestPayment', 'tiers'] });
  const term = isTerm(type);
  const earns = payment !== 'NONE';
  const start = <StartFields {...{ control, mappingSets, moreMappingSets }} />;
  if (type === 'MEMBER_DEPOSIT') {
    return [
      {
        label: 'Rules',
        helper: '',
        labels: {
          ...START_LABELS,
          minimumInterestBalance: `Lowest balance that earns (${currencyCode})`,
        },
        content: (
          <>
            {start}
            <EarningField control={control} currencyCode={currencyCode} />
          </>
        ),
      },
    ];
  }
  const interestLabels: DraftStep<RulesFormValues>['labels'] = {
    ...(term ? {} : { interestPayment: 'Interest is paid' }),
    ...(earns
      ? {
          tiers: 'Rates',
          ...(tiers.length > 1 ? { tierMethod: 'A higher rate applies to' } : {}),
          minimumInterestBalance: `Lowest balance that earns (${currencyCode})`,
        }
      : {}),
  };
  return [
    { label: 'Start', helper: 'When, and which accounts', labels: START_LABELS, content: start },
    {
      label: 'Interest',
      helper: 'When it is paid, and the rates',
      labels: interestLabels,
      content: (
        <>
          {term ? (
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              Interest is paid when the deposit ends. A deposit keeps the rate it started with.
            </Typography>
          ) : (
            <DraftSelect
              control={control}
              name="interestPayment"
              label="Interest is paid"
              required
              options={optionsOf(PAYMENT_CHOICES, PAYMENT_LABELS)}
            />
          )}
          {earns && (
            <>
              <RateSteps
                control={control}
                currencyCode={currencyCode}
                startsFrom={term ? 'amount' : 'balance'}
              />
              {tiers.length > 1 && (
                <DraftSelect
                  control={control}
                  name="tierMethod"
                  label="A higher rate applies to"
                  required
                  options={optionsOf(TIER_METHODS, METHOD_LABELS)}
                />
              )}
              <EarningField control={control} currencyCode={currencyCode} />
            </>
          )}
        </>
      ),
    },
    term
      ? termStep(control, type)
      : accessStep(control, { currencyCode, holiday: type === 'HOLIDAY' }),
    {
      label: 'Review',
      helper: 'Check, then send',
      wide: true,
      labels: {},
      content: (
        <ReviewStep
          control={control}
          type={type}
          currencyCode={currencyCode}
          mappingSets={mappingSets}
        />
      ),
    },
  ];
}

function termStep(
  control: Control<RulesFormValues>,
  type: ProductType,
): DraftStep<RulesFormValues> {
  const labels = {
    ...(type === 'FIXED'
      ? { termMonthsMin: 'Shortest term (months)', termMonthsMax: 'Longest term (months)' }
      : { callNoticeDays: 'Days of notice' }),
    earlyInterestPercent: 'Interest kept when ended early (%)',
  };
  return {
    label: 'The term',
    helper: 'How long, and ending early',
    labels,
    content: (
      <>
        {type === 'FIXED' ? (
          <>
            <DraftTextField
              control={control}
              name="termMonthsMin"
              label="Shortest term (months)"
              required
              maxLength={3}
            />
            <DraftTextField
              control={control}
              name="termMonthsMax"
              label="Longest term (months)"
              required
              maxLength={3}
              help="At most 120. Enter the same number twice for one length only."
            />
          </>
        ) : (
          <DraftTextField
            control={control}
            name="callNoticeDays"
            label="Days of notice"
            required
            maxLength={3}
            help="How long before it is paid back a member has to ask."
          />
        )}
        <DraftTextField
          control={control}
          name="earlyInterestPercent"
          label="Interest kept when ended early (%)"
          required
          maxLength={6}
          help="Of the interest earned so far. The member always gets back all of what they deposited."
        />
      </>
    ),
  };
}

function accessStep(
  control: Control<RulesFormValues>,
  { currencyCode, holiday }: { currencyCode: string; holiday: boolean },
): DraftStep<RulesFormValues> {
  const labels = {
    minimumBalance: `Must stay in the account (${currencyCode})`,
    withdrawalLimitCount: 'Withdrawals a month, at most',
    ...(holiday
      ? { withdrawalsFrom: 'First month it can be taken out', withdrawalsTo: 'Last month' }
      : {}),
    withdrawalCharge: `Charge for each withdrawal (${currencyCode})`,
    monthlyCharge: `Charge each month (${currencyCode})`,
    belowMinimumCharge: `Charge for a month below the least (${currencyCode})`,
    dormancyMonths: 'Months without use before it is dormant',
  };
  return {
    label: 'Rules and charges',
    helper: 'Taking money out',
    labels,
    content: (
      <>
        <DraftTextField
          control={control}
          name="minimumBalance"
          label={labels.minimumBalance}
          maxLength={24}
          help="Optional. Leave it blank when all of it can be taken out."
        />
        <DraftTextField
          control={control}
          name="withdrawalLimitCount"
          label={labels.withdrawalLimitCount}
          maxLength={3}
          help="Optional. Leave it blank for no limit."
        />
        {holiday && (
          <>
            <DraftSelect
              control={control}
              name="withdrawalsFrom"
              label="First month it can be taken out"
              emptyLabel="All year"
              options={MONTHS}
            />
            <DraftSelect
              control={control}
              name="withdrawalsTo"
              label="Last month"
              emptyLabel="All year"
              options={MONTHS}
            />
          </>
        )}
        <DraftTextField
          control={control}
          name="withdrawalCharge"
          label={labels.withdrawalCharge}
          maxLength={24}
          help="Optional. Leave a charge blank when there is none."
        />
        <DraftTextField
          control={control}
          name="monthlyCharge"
          label={labels.monthlyCharge}
          maxLength={24}
        />
        <DraftTextField
          control={control}
          name="belowMinimumCharge"
          label={labels.belowMinimumCharge}
          maxLength={24}
          help="Optional. For a month that ends with less than what must stay in the account."
        />
        <DraftTextField
          control={control}
          name="dormancyMonths"
          label={labels.dormancyMonths}
          required
          maxLength={3}
          help="From 1 to 120. A member then has to come in before the money moves again."
        />
      </>
    ),
  };
}

/** Everything that is about to be sent, in the wording the approver reads. */
function ReviewStep({
  control,
  type,
  currencyCode,
  mappingSets,
}: {
  control: Control<RulesFormValues>;
  type: ProductType;
  currencyCode: string;
  mappingSets: readonly SelectOption[];
}) {
  const values = useWatch({ control }) as RulesFormValues;
  const set = mappingSets.find(({ value }) => value === values.mappingSetId)?.label ?? '';
  return (
    <DescriptionList
      items={[
        { label: 'Start', value: formatBusinessDate(toWireDate(values.effectiveFrom), 'long') },
        ...ruleItems(statedRules(values, type, currencyCode), type, set),
      ]}
    />
  );
}
