'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch, type Resolver } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { INTEREST_ROUTES } from '@/modules/administration/bylaws/bylaw-contract';
import { INTEREST_ROUTE_LABELS } from '@/modules/administration/bylaws/bylaw-rules';
import {
  DraftForm,
  DraftPicker,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { formatMoney, isTerm, TYPE_LABELS } from '../../products/deposit-product-rules';
import { openDepositAccount } from '../deposit-account-actions';
import { openAccountSchema, type OpenAccountValues } from '../deposit-account-schemas';
import type { OpeningOption } from '../opening-service';
import { detailsLabels, SavingsDetailsFields } from './savings-details-fields';

interface OpenAccountFormProps {
  memberId: string;
  options: readonly OpeningOption[];
  /** Says which products are missing from the choice. */
  productNote: string | null;
  branchName: string;
  /** The business date (ISO). */
  today: string;
  /** The by-laws' least monthly amount, where the reader may see it. */
  least: { amount: string; currency: string } | null;
  cancelHref: string;
  contextOrganisationId: string;
}

/** Opens an account for a member. What it asks for follows what is opened. */
export function OpenAccountForm({
  memberId,
  options,
  productNote,
  branchName,
  today,
  least,
  cancelHref,
  contextOrganisationId,
}: OpenAccountFormProps) {
  const optionOf = (productId: string) =>
    options.find((candidate) => candidate.productId === productId);
  const resolver: Resolver<OpenAccountValues> = (values, context, settings) => {
    const chosen = optionOf(values.productId);
    const schema = openAccountSchema(
      chosen
        ? { type: chosen.type, currencyCode: chosen.currencyCode, today, least: least?.amount }
        : null,
    );
    return zodResolver(schema)(values, context, settings);
  };
  const form = useForm<OpenAccountValues>({
    resolver,
    defaultValues: {
      productId: options.length === 1 ? (options[0]?.productId ?? '') : '',
      name: '',
      childName: '',
      childBornOn: '',
      targetAmount: '',
      targetOn: '',
      monthlyAmount: '',
      interestRoute: '',
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const option = optionOf(useWatch({ control, name: 'productId' }));
  const savings = option !== undefined && option.type !== 'MEMBER_DEPOSIT';
  const monthlyLabel = `Monthly amount (${option?.currencyCode ?? ''})`;
  const state = useDraftForm(form, {
    action: openDepositAccount,
    labels: {
      productId: 'What to open',
      ...(savings ? detailsLabels(option.type, option.currencyCode) : {}),
      ...(option && !savings
        ? { monthlyAmount: monthlyLabel, interestRoute: 'Yearly interest goes to' }
        : {}),
    },
    sent: {
      memberId,
      productType: option?.type ?? '',
      currencyCode: option?.currencyCode ?? '',
    },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Open account" cancelHref={cancelHref}>
      <Alert severity="info" role="note">
        It opens empty in {branchName}, the member&apos;s home branch. It needs no second person.
      </Alert>
      <DraftPicker
        control={control}
        name="productId"
        label="What to open"
        required
        options={options.map(({ productId, name, type }) => ({
          value: productId,
          label: name === TYPE_LABELS[type] ? name : `${name} (${TYPE_LABELS[type]})`,
        }))}
        help={productNote ?? undefined}
      />
      {savings && (
        <SavingsDetailsFields
          control={control}
          type={option.type}
          currencyCode={option.currencyCode}
        />
      )}
      {option && isTerm(option.type) && (
        <Alert severity="info" role="note">
          The fixed period starts later, once the member&apos;s money is in the account.
        </Alert>
      )}
      {option && !savings && (
        <>
          <DraftTextField
            control={control}
            name="monthlyAmount"
            label={monthlyLabel}
            maxLength={24}
            help={
              least
                ? `What the member agrees to pay from this month on, at least ${formatMoney(least.amount, least.currency)}. Blank follows the by-laws.`
                : 'What the member agrees to pay from this month on. Blank follows the by-laws.'
            }
          />
          <DraftSelect
            control={control}
            name="interestRoute"
            label="Yearly interest goes to"
            emptyLabel="As the by-laws say"
            options={INTEREST_ROUTES.map((value) => ({
              value,
              label: INTEREST_ROUTE_LABELS[value],
            }))}
          />
        </>
      )}
    </DraftForm>
  );
}
