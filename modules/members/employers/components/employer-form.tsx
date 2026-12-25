'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { DraftForm, DraftTextField } from '../../applications/components/draft-form-parts';
import { useDraftForm } from '../../applications/components/use-draft-form';
import { changeEmployer, registerEmployer } from '../employer-actions';
import { EMPLOYERS_PATH } from '../employer-rules';
import {
  changeFormSchema,
  CODE_MAX,
  NAME_MAX,
  registerFormSchema,
  type ChangeFormValues,
  type RegisterFormValues,
} from '../employer-schemas';

const NAME = 'Name';
const CHECK_OFF = 'Check-off code';
const CHECK_OFF_HELP =
  'The code the employer uses when it deducts from salaries. Employers can share one.';

/** Three fields. The code never changes afterwards, which its help says before it is typed. */
export function RegisterEmployerForm({ contextOrganisationId }: { contextOrganisationId: string }) {
  const form = useForm<RegisterFormValues>({
    resolver: zodResolver(registerFormSchema),
    defaultValues: { code: '', name: '', checkOffCode: '' },
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: registerEmployer,
    labels: { code: 'Code', name: NAME, checkOffCode: CHECK_OFF },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Register employer" cancelHref={EMPLOYERS_PATH}>
      <DraftTextField
        control={control}
        name="code"
        label="Code"
        required
        maxLength={CODE_MAX}
        help="Your own short code for the employer, such as TEA-01. It can't be changed later."
      />
      <DraftTextField control={control} name="name" label={NAME} required maxLength={NAME_MAX} />
      <DraftTextField
        control={control}
        name="checkOffCode"
        label={CHECK_OFF}
        maxLength={CODE_MAX}
        help={`Optional. ${CHECK_OFF_HELP}`}
      />
    </DraftForm>
  );
}

interface ChangeEmployerFormProps {
  employerId: string;
  /** The version the page was opened on. */
  rowVersion: number;
  defaults: ChangeFormValues;
  contextOrganisationId: string;
}

export function ChangeEmployerForm({
  employerId,
  rowVersion,
  defaults,
  contextOrganisationId,
}: ChangeEmployerFormProps) {
  const form = useForm<ChangeFormValues>({
    resolver: zodResolver(changeFormSchema),
    defaultValues: defaults,
  });
  const { control } = form;
  useUnsavedForm(control);
  const state = useDraftForm(form, {
    action: changeEmployer,
    labels: { name: NAME, checkOffCode: CHECK_OFF },
    sent: { employerId, rowVersion: String(rowVersion) },
    contextOrganisationId,
  });
  const record = `${EMPLOYERS_PATH}/${employerId}`;
  return (
    <DraftForm
      state={state}
      submitLabel="Send for approval"
      cancelHref={record}
      reloadHref={`${record}/edit`}
    >
      <DraftTextField control={control} name="name" label={NAME} required maxLength={NAME_MAX} />
      <DraftTextField
        control={control}
        name="checkOffCode"
        label={CHECK_OFF}
        maxLength={CODE_MAX}
        help={
          defaults.checkOffCode
            ? `Optional. Clear it to remove it. ${CHECK_OFF_HELP}`
            : `Optional. ${CHECK_OFF_HELP}`
        }
      />
    </DraftForm>
  );
}
