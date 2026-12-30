'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { DraftForm } from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import type { ProductType } from '../../products/deposit-product-contract';
import { changeSavingsDetails } from '../deposit-account-actions';
import { accountPath } from '../deposit-account-rules';
import { detailsFormSchema, type DetailsFormValues } from '../deposit-account-schemas';
import { detailsLabels, SavingsDetailsFields } from './savings-details-fields';

interface SavingsDetailsFormProps {
  accountId: string;
  type: ProductType;
  currencyCode: string;
  today: string;
  stated: DetailsFormValues;
  contextOrganisationId: string;
}

/** Changes what is stated about a savings account. All of it is sent, because it replaces what was. */
export function SavingsDetailsForm({
  accountId,
  type,
  currencyCode,
  today,
  stated,
  contextOrganisationId,
}: SavingsDetailsFormProps) {
  const schema = useMemo(
    () => detailsFormSchema({ type, currencyCode, today }),
    [type, currencyCode, today],
  );
  const form = useForm<DetailsFormValues>({
    resolver: zodResolver(schema),
    defaultValues: stated,
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: changeSavingsDetails,
    labels: detailsLabels(type, currencyCode),
    sent: { accountId, productType: type, currencyCode },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Save" cancelHref={accountPath('savings', accountId)}>
      <SavingsDetailsFields control={control} type={type} currencyCode={currencyCode} />
    </DraftForm>
  );
}
