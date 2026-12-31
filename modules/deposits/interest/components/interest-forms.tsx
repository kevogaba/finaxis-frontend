'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { FormAction } from '@/lib/api/action-result';
import type { SelectOption } from '@/lib/countries';
import { FileField } from '@/modules/members/applications/components/document-form';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { attachMinute, declareInterest, proposeLeavingRate } from '../interest-actions';
import { declarationPath, INTEREST_PATH, LEAVING_RATES_PATH } from '../interest-rules';
import {
  declareInterestSchema,
  leavingRateSchema,
  minuteFormSchema,
  type DeclareInterestValues,
  type LeavingRateValues,
  type MinuteFormValues,
} from '../interest-schemas';

/** The one option there is, chosen already. */
const onlyOf = (options: readonly SelectOption[]) =>
  options.length === 1 ? (options[0]?.value ?? '') : '';

const DECLARE_LABELS = {
  productId: 'Product',
  fiscalYearId: 'Year',
  ratePercent: 'Rate a year (%)',
  appropriationId: 'Surplus it is paid from',
} as const;

/** Declares a year's rate. The surplus is asked only where one is set aside or the by-laws ask it. */
export function DeclareInterestForm({
  products,
  years,
  surpluses,
  contextOrganisationId,
}: {
  products: readonly SelectOption[];
  years: readonly SelectOption[];
  /** `null` where no surplus comes into it. */
  surpluses: readonly SelectOption[] | null;
  contextOrganisationId: string;
}) {
  const form = useForm<DeclareInterestValues>({
    resolver: zodResolver(declareInterestSchema),
    defaultValues: {
      productId: onlyOf(products),
      fiscalYearId: '',
      ratePercent: '',
      appropriationId: '',
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: declareInterest,
    labels: DECLARE_LABELS,
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Work it out" cancelHref={INTEREST_PATH}>
      <DraftSelect
        control={control}
        name="productId"
        label={DECLARE_LABELS.productId}
        required
        options={products}
      />
      <DraftSelect
        control={control}
        name="fiscalYearId"
        label={DECLARE_LABELS.fiscalYearId}
        required
        options={years}
        help="The year must be over, and its last month still open in the books."
      />
      <DraftTextField
        control={control}
        name="ratePercent"
        label={DECLARE_LABELS.ratePercent}
        required
        maxLength={8}
        help="What the members agreed to, such as 9.5."
      />
      {surpluses && (
        <DraftSelect
          control={control}
          name="appropriationId"
          label={DECLARE_LABELS.appropriationId}
          options={surpluses}
          emptyLabel="Not from a surplus"
          help="A year whose surplus has an amount set aside for this interest."
        />
      )}
    </DraftForm>
  );
}

const RATE_LABELS = {
  productId: 'Product',
  ratePercent: 'Rate a year (%)',
  effectiveFrom: 'First day',
} as const;

export function LeavingRateForm({
  products,
  contextOrganisationId,
}: {
  products: readonly SelectOption[];
  contextOrganisationId: string;
}) {
  const form = useForm<LeavingRateValues>({
    resolver: zodResolver(leavingRateSchema),
    defaultValues: { productId: onlyOf(products), ratePercent: '', effectiveFrom: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: proposeLeavingRate,
    labels: RATE_LABELS,
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Propose rate" cancelHref={LEAVING_RATES_PATH}>
      <DraftSelect
        control={control}
        name="productId"
        label={RATE_LABELS.productId}
        required
        options={products}
      />
      <DraftTextField
        control={control}
        name="ratePercent"
        label={RATE_LABELS.ratePercent}
        required
        maxLength={8}
      />
      <DraftTextField
        control={control}
        name="effectiveFrom"
        type="date"
        label={RATE_LABELS.effectiveFrom}
        required
        help="The business date or later, within a year. It replaces the rate used until then."
      />
    </DraftForm>
  );
}

export function MinuteForm({
  declarationId,
  contextOrganisationId,
}: {
  declarationId: string;
  contextOrganisationId: string;
}) {
  const form = useForm<MinuteFormValues>({
    resolver: zodResolver(minuteFormSchema) as never,
    defaultValues: { file: null },
  });
  const { control, getValues } = form;
  useUnsavedForm(control);
  // A file has no JSON form, so it goes beside the values.
  const action: FormAction = async (previous, formData) => {
    const file = getValues('file');
    if (file) formData.set('file', file);
    return await attachMinute(previous, formData);
  };
  const state = useDraftForm(form, {
    action,
    labels: { file: 'File' },
    sent: { declarationId },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Attach minute"
      cancelHref={declarationPath(declarationId)}
    >
      <FileField control={control} />
    </DraftForm>
  );
}
