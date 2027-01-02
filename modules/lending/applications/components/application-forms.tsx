'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm, useWatch } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { DraftForm } from '@/modules/members/applications/components/draft-form-parts';
import { DraftWizard } from '@/modules/members/applications/components/draft-wizard';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { saveApplication, startApplication } from '../application-actions';
import { APPLICATIONS_PATH, requestPath } from '../application-rules';
import {
  applicationFormSchema,
  newApplication,
  type ApplicationFormValues,
  type LoanBounds,
} from '../application-schemas';
import {
  boundsFrom,
  INCOME_LABELS,
  IncomeFields,
  LOAN_LABELS,
  LoanFields,
  OTHER_LOANS_LABELS,
  type LoanOnForm,
} from './application-fields';
import { OtherLoansField } from './other-loans-field';

interface ProductOption extends LoanBounds {
  productId: string;
  versionId: string | null;
  name: string;
  amountFixed?: boolean;
}
/** The running loan that an application changes. */
export interface ChangedLoan {
  loanId: string;
  kind: string;
  /** What the officer needs to know of it. */
  note: string;
  /** What is owed of it today, where the amount starts there. */
  amount?: string;
}

/** A new application, in three steps. It is saved once, at the end, as the officer's own draft. */
export function NewApplicationForm({
  memberId,
  options,
  change,
  contextOrganisationId,
}: {
  memberId: string;
  options: readonly ProductOption[];
  change?: ChangedLoan;
  contextOrganisationId: string;
}) {
  const loanOf = (productId: string): LoanOnForm | undefined =>
    options.find((option) => option.productId === productId);
  const schema = useMemo(
    () =>
      applicationFormSchema((productId) => options.find((each) => each.productId === productId)),
    [options],
  );
  const form = useForm<ApplicationFormValues>({
    resolver: zodResolver(schema),
    defaultValues: newApplication(
      options.length === 1 ? (options[0]?.productId ?? '') : '',
      change?.amount,
    ),
  });
  const { control } = form;
  useUnsavedForm(control);
  const productId = useWatch({ control, name: 'productId' });
  const currencyCode = loanOf(productId)?.currencyCode ?? '';
  const state = useDraftForm(form, {
    action: startApplication,
    labels: { ...LOAN_LABELS, ...INCOME_LABELS, ...OTHER_LOANS_LABELS },
    sent: { memberId, ...(change && { kind: change.kind, loanId: change.loanId }) },
    contextOrganisationId,
  });
  return (
    <DraftWizard
      label="New application"
      form={form}
      state={state}
      submitLabel="Save application"
      cancelHref={APPLICATIONS_PATH}
      steps={[
        {
          label: 'The loan',
          helper: 'How much, for how long and for what',
          labels: LOAN_LABELS,
          content: (
            <>
              {change && <Alert severity="info">{change.note}</Alert>}
              <LoanFields
                control={control}
                products={
                  change && options.length === 1
                    ? undefined
                    : options.map(({ productId: value, name }) => ({ value, label: name }))
                }
                loanOf={loanOf}
              />
            </>
          ),
        },
        {
          label: 'Income',
          helper: 'What the member earns and spends',
          labels: INCOME_LABELS,
          content: <IncomeFields control={control} currencyCode={currencyCode} />,
        },
        {
          label: 'Other loans',
          helper: 'What they owe elsewhere',
          labels: OTHER_LOANS_LABELS,
          content: <OtherLoansField control={control} currencyCode={currencyCode} />,
        },
      ]}
    />
  );
}

export type EditedPart = 'loan' | 'income' | 'other-loans';
const PART_LABELS = {
  loan: {
    amount: LOAN_LABELS.amount,
    instalments: LOAN_LABELS.instalments,
    purpose: LOAN_LABELS.purpose,
    activity: LOAN_LABELS.activity,
    insider: LOAN_LABELS.insider,
    consent: LOAN_LABELS.consent,
  },
  income: INCOME_LABELS,
  'other-loans': OTHER_LOANS_LABELS,
} as const;

/** One part of a draft on a form of its own. What it doesn't show is sent as it was read. */
export function EditApplicationForm({
  applicationId,
  rowVersion,
  part,
  defaults,
  currencyCode,
  loan,
  reloadHref,
  contextOrganisationId,
}: {
  applicationId: string;
  rowVersion: number;
  part: EditedPart;
  defaults: ApplicationFormValues;
  currencyCode: string;
  /** The draft's product under its rules, where the reader may see them. */
  loan?: LoanOnForm;
  reloadHref: string;
  contextOrganisationId: string;
}) {
  // Only the loan's own page judges it: another part is saved whatever became of the product.
  const schema = useMemo(
    () => applicationFormSchema(part === 'loan' ? boundsFrom(() => loan) : undefined),
    [part, loan],
  );
  const form = useForm<ApplicationFormValues>({
    resolver: zodResolver(schema),
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: saveApplication,
    labels: PART_LABELS[part],
    sent: {
      applicationId,
      rowVersion: String(rowVersion),
      part: part === 'loan' ? 'loan' : 'finances',
    },
    contextOrganisationId,
  });
  return (
    <DraftForm
      state={state}
      submitLabel="Save changes"
      cancelHref={requestPath(applicationId)}
      reloadHref={reloadHref}
    >
      {part === 'loan' ? (
        <LoanFields control={control} loanOf={() => loan} />
      ) : part === 'income' ? (
        <IncomeFields control={control} currencyCode={currencyCode} />
      ) : (
        <OtherLoansField control={control} currencyCode={currencyCode} />
      )}
    </DraftForm>
  );
}
