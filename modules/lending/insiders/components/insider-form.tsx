'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import { useController, useForm, useWatch } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import { UserPicker } from '@/modules/administration/users/components/user-picker';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { optionsOf } from '../../products/loan-product-rules';
import { proposeInsider } from '../insider-actions';
import { CAPACITIES, RELATIONSHIPS } from '../insider-contract';
import { CAPACITY_LABELS, INSIDERS_PATH, RELATIONSHIP_LABELS } from '../insider-rules';
import {
  insiderFormSchema,
  MEMBER_NUMBER_MAX,
  NEW_INSIDER,
  type InsiderFormValues,
} from '../insider-schemas';

const LABELS = {
  memberNumber: 'Member number',
  capacity: 'Why they are an insider',
  effectiveFrom: 'Since',
};
const RELATED_LABELS = {
  relatedNumber: "The insider's member number",
  relationship: 'How they are related',
};
const LOGIN_LABEL = 'Staff login';

interface InsiderFormProps {
  /** Whether this person may look for a staff login. */
  findsStaff: boolean;
  contextOrganisationId: string;
}

/** One person for the register. A member is found by number, which stays out of the address. */
export function InsiderForm({ findsStaff, contextOrganisationId }: InsiderFormProps) {
  const form = useForm<InsiderFormValues>({
    resolver: zodResolver(insiderFormSchema),
    defaultValues: NEW_INSIDER,
  });
  const { control } = form;
  useUnsavedForm(control);
  const related = useWatch({ control, name: 'capacity' }) === 'RELATED';
  const { field, fieldState } = useController({ control, name: 'userId' });
  const state = useDraftForm(form, {
    action: proposeInsider,
    labels: {
      ...LABELS,
      ...(related ? RELATED_LABELS : {}),
      ...(findsStaff ? { userId: LOGIN_LABEL } : {}),
    },
    contextOrganisationId,
  });
  return (
    <DraftForm state={state} submitLabel="Send for approval" cancelHref={INSIDERS_PATH}>
      <DraftTextField
        control={control}
        name="memberNumber"
        label={LABELS.memberNumber}
        required
        maxLength={MEMBER_NUMBER_MAX}
        help="The person to add. They must be a member."
      />
      <DraftSelect
        control={control}
        name="capacity"
        label={LABELS.capacity}
        required
        options={optionsOf(CAPACITIES, CAPACITY_LABELS)}
      />
      {related && (
        <>
          <DraftTextField
            control={control}
            name="relatedNumber"
            label={RELATED_LABELS.relatedNumber}
            required
            maxLength={MEMBER_NUMBER_MAX}
            help="The member they are related to."
          />
          <DraftSelect
            control={control}
            name="relationship"
            label={RELATED_LABELS.relationship}
            required
            options={optionsOf(RELATIONSHIPS, RELATIONSHIP_LABELS)}
          />
        </>
      )}
      {findsStaff ? (
        <UserPicker
          name="userId"
          label={LOGIN_LABEL}
          inputRef={field.ref}
          onChange={(user) => {
            field.onChange(user?.id ?? '');
          }}
          error={fieldState.error?.message}
          helperText="Only for somebody who signs in to Finaxis. It stops them deciding on their own loan or a relative's."
        />
      ) : (
        <Alert severity="info">
          Your role doesn&apos;t let you look for staff logins. If this person signs in to Finaxis,
          ask somebody who can to add them, so that they can&apos;t decide on their own loan.
        </Alert>
      )}
      <DraftTextField
        control={control}
        name="effectiveFrom"
        label={LABELS.effectiveFrom}
        type="date"
        required
        help="The day they became an insider. It can be in the past."
      />
    </DraftForm>
  );
}
