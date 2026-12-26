'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Typography from '@mui/material/Typography';
import {
  useForm,
  type Control,
  type FieldValues,
  type Path,
  type UseFormReturn,
} from 'react-hook-form';
import { SectionCard } from '@/components/data-display/section-card';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { FormAction } from '@/lib/api/action-result';
import type { SelectOption } from '@/lib/countries';
import { FileField } from '@/modules/members/applications/components/document-form';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import {
  DraftWizard,
  type DraftStep,
} from '@/modules/members/applications/components/draft-wizard';
import {
  useDraftForm,
  type DraftFormState,
} from '@/modules/members/applications/components/use-draft-form';
import { attachCapitalEvidence, changeDividendRates, declareDividend } from '../dividend-actions';
import { dividendPath, DIVIDENDS_PATH } from '../dividend-rules';
import {
  declareFormSchema,
  evidenceFormSchema,
  ratesFormSchema,
  rateSteps,
  type DividendFormValues,
  type EvidenceFormValues,
} from '../dividend-schemas';

interface Product {
  id: string;
  name: string;
}

const rateLabel = ({ name }: Product) => `Rate for ${name} (%)`;
const rateLabels = (products: readonly Product[]) =>
  Object.fromEntries(products.map((product) => [`rates.${product.id}`, rateLabel(product)]));

/** One rate for each share product, side by side with nothing else: a blank one earns nothing. */
function RateFields<V extends FieldValues & { rates: Record<string, string> }>({
  control,
  products,
}: {
  control: Control<V>;
  products: readonly Product[];
}) {
  return (
    <>
      {products.map((product) => (
        <DraftTextField
          key={product.id}
          control={control}
          name={`rates.${product.id}` as Path<V>}
          label={rateLabel(product)}
          maxLength={8}
          help="Optional. Left empty, these shares earn nothing."
        />
      ))}
    </>
  );
}

/** One form where every field fits, and steps where they don't: `first`, then the rates by eight. */
function RatesFrame<V extends FieldValues & { rates: Record<string, string> }>({
  title,
  form,
  state,
  products,
  first,
  submitLabel,
  cancelHref,
}: {
  title: string;
  form: UseFormReturn<V>;
  state: DraftFormState;
  products: readonly Product[];
  /** What is asked before the rates: one field. */
  first?: DraftStep<V>;
  submitLabel: string;
  cancelHref: string;
}) {
  const { control } = form;
  const groups = rateSteps(products, first ? 1 : 0);
  if (!groups) {
    return (
      <SectionCard title={title}>
        <DraftForm state={state} submitLabel={submitLabel} cancelHref={cancelHref}>
          {first?.content}
          <RateFields control={control} products={products} />
        </DraftForm>
      </SectionCard>
    );
  }
  const rates = groups.map((group, index): DraftStep<V> => ({
    label: groups.length === 1 ? 'Rates' : `Rates, part ${String(index + 1)}`,
    helper: 'A rate for each share product.',
    labels: rateLabels(group) as DraftStep<V>['labels'],
    content: <RateFields control={control} products={group} />,
  }));
  return (
    <DraftWizard
      label={title}
      form={form}
      state={state}
      steps={first ? [first, ...rates] : rates}
      submitLabel={submitLabel}
      cancelHref={cancelHref}
    />
  );
}

export function DeclareDividendForm({
  surpluses,
  products,
  rates,
  contextOrganisationId,
}: {
  surpluses: readonly SelectOption[];
  products: readonly Product[];
  /** Every product by its id, blank. */
  rates: Record<string, string>;
  contextOrganisationId: string;
}) {
  const [only] = surpluses;
  const form = useForm<DividendFormValues>({
    resolver: zodResolver(declareFormSchema) as never,
    defaultValues: {
      appropriationId: surpluses.length === 1 && only ? only.value : '',
      rates,
    },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: declareDividend,
    labels: { appropriationId: 'Surplus', ...rateLabels(products) },
    contextOrganisationId,
  });
  return (
    <RatesFrame
      title="Dividend"
      form={form}
      state={state}
      products={products}
      first={{
        label: 'Surplus',
        helper: 'The year the dividend is paid from.',
        labels: { appropriationId: 'Surplus' },
        content: (
          <>
            <DraftSelect
              control={control}
              name="appropriationId"
              label="Surplus"
              required
              options={surpluses}
              help="The year whose surplus has an amount set aside for a dividend."
            />
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              Declaring saves a draft and works out what each account earns. Nothing is posted.
            </Typography>
          </>
        ),
      }}
      submitLabel="Declare dividend"
      cancelHref={DIVIDENDS_PATH}
    />
  );
}

export function DividendRatesForm({
  dividendId,
  products,
  rates,
  contextOrganisationId,
}: {
  dividendId: string;
  products: readonly Product[];
  rates: Record<string, string>;
  contextOrganisationId: string;
}) {
  const form = useForm<Pick<DividendFormValues, 'rates'>>({
    resolver: zodResolver(ratesFormSchema) as never,
    defaultValues: { rates },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: changeDividendRates,
    labels: rateLabels(products),
    sent: { dividendId },
    contextOrganisationId,
  });
  return (
    <RatesFrame
      title="Rates"
      form={form}
      state={state}
      products={products}
      submitLabel="Save rates"
      cancelHref={dividendPath(dividendId)}
    />
  );
}

export function CapitalEvidenceForm({
  dividendId,
  contextOrganisationId,
}: {
  dividendId: string;
  contextOrganisationId: string;
}) {
  const form = useForm<EvidenceFormValues>({
    resolver: zodResolver(evidenceFormSchema) as never,
    defaultValues: { file: null },
  });
  const { control, getValues } = form;
  useUnsavedForm(control);
  // A file has no JSON form, so it goes beside the values.
  const action: FormAction = async (previous, formData) => {
    const file = getValues('file');
    if (file) formData.set('file', file);
    return await attachCapitalEvidence(previous, formData);
  };
  const state = useDraftForm(form, {
    action,
    labels: { file: 'File' },
    sent: { dividendId },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Attach file" cancelHref={dividendPath(dividendId)}>
      <FileField control={control} />
    </DraftForm>
  );
}
