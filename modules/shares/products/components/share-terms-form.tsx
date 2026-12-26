'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { SelectOption } from '@/lib/countries';
import {
  DraftForm,
  DraftPicker,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import type { ShareClass } from '../share-product-contract';
import { proposeShareTerms } from '../share-product-actions';
import { productPath } from '../share-product-rules';
import { REFERENCE_MAX, termsFormSchema, type TermsFormValues } from '../share-product-schemas';

interface ShareTermsFormProps {
  product: { id: string; shareClass: ShareClass; currencyCode: string };
  defaults: TermsFormValues;
  mappingSets: readonly SelectOption[];
  /** There are more approved sets than the picker holds. */
  moreMappingSets: boolean;
  contextOrganisationId: string;
}

const YES_NO: readonly SelectOption[] = [
  { value: 'true', label: 'Yes' },
  { value: 'false', label: 'No' },
];

/** The whole terms: what isn't changed stays as the approved version has it. */
export function ShareTermsForm({
  product,
  defaults,
  mappingSets,
  moreMappingSets,
  contextOrganisationId,
}: ShareTermsFormProps) {
  const { currencyCode } = product;
  const schema = useMemo(() => termsFormSchema(currencyCode), [currencyCode]);
  const form = useForm<TermsFormValues>({
    resolver: zodResolver(schema) as never,
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const labels = {
    effectiveFrom: 'Start date',
    parValue: `Price of one share (${currencyCode})`,
    minimumPaid: `Least a member holds (${currencyCode})`,
    transferable: 'Can members transfer these shares?',
    seizableOnDefault: 'Can these shares pay an unpaid loan?',
    mappingSetId: 'Account mapping set',
    regulatorApprovalReference: "Regulator's approval reference",
  } as const;
  const state = useDraftForm(form, {
    action: proposeShareTerms,
    labels,
    sent: { productId: product.id, currencyCode },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Send for approval"
      cancelHref={productPath(product.id)}
      reloadHref={`${productPath(product.id)}/terms/new`}
    >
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
        name="parValue"
        label={labels.parValue}
        required
        maxLength={24}
      />
      <DraftTextField
        control={control}
        name="minimumPaid"
        label={labels.minimumPaid}
        required
        maxLength={24}
        help={
          product.shareClass === 'COMPULSORY'
            ? 'An amount of money, not a number of shares. At least the minimum share capital in your by-laws.'
            : 'An amount of money, not a number of shares. Enter 0 for no minimum.'
        }
      />
      <DraftSelect
        control={control}
        name="transferable"
        label={labels.transferable}
        required
        options={YES_NO}
      />
      <DraftSelect
        control={control}
        name="seizableOnDefault"
        label={labels.seizableOnDefault}
        required
        options={YES_NO}
        help={
          product.shareClass === 'COMPULSORY'
            ? 'For compulsory shares the law decides whether this is allowed.'
            : 'Whether the institution can use the shares when a member stops paying a loan.'
        }
      />
      <DraftPicker
        control={control}
        name="mappingSetId"
        label={labels.mappingSetId}
        required
        options={mappingSets}
        help={`The accounts that share payments, transfers and dividends post to.${
          moreMappingSets ? ' Only the first 100 approved sets are listed.' : ''
        }`}
      />
      <DraftTextField
        control={control}
        name="regulatorApprovalReference"
        label={labels.regulatorApprovalReference}
        maxLength={REFERENCE_MAX}
        help="Optional. Needed only where the law asks for approval of a higher price or minimum."
      />
    </DraftForm>
  );
}
