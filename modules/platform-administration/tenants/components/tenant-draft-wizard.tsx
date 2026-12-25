'use client';

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type SyntheticEvent,
} from 'react';
import { unstable_rethrow } from 'next/navigation';
import {
  Controller,
  useForm,
  useWatch,
  type Control,
  type FieldErrors,
  type UseFormTrigger,
} from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { DescriptionList } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import { WizardForm, type WizardStep } from '@/components/data-display/wizard-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { isoToBusinessDate } from '@/lib/business-date';
import { formatBusinessDate } from '@/lib/format';
import type { PackLookup } from '../../regulatory/pack-actions';
import { amendTenantDraft, createTenantDraft } from '../tenant-actions';
import { TenantPackField } from './tenant-pack-field';
import { packStatusOf, useCountryPacks, type PackStatus } from './use-country-packs';
import {
  changedTenantFields,
  tenantDraftSchema,
  tenantDraftWithoutAdministratorSchema,
  type TenantDraftValues,
  type TenantFormOptions,
  type TenantOption,
} from '../tenant-rules';
import { PhoneField } from '@/components/data-display/phone-field';

type FieldName = keyof TenantDraftValues;
type OptionName = 'countryCode' | 'baseCurrencyCode' | 'timezone' | 'defaultTimezoneSetting';

interface DraftStep extends WizardStep {
  fields: readonly FieldName[];
  /** Said in place of the fields when the step has none (on the step and its review card). */
  note?: string;
}

const INSTITUTION: DraftStep = {
  label: 'Institution',
  helper: 'Identity, locale and the first business date',
  fields: [
    'tenantCode',
    'displayName',
    'legalName',
    'registrationNumber',
    'countryCode',
    'baseCurrencyCode',
    'timezone',
    'regulatoryPackCode',
    'businessDate',
  ],
};
const ADMINISTRATOR: DraftStep = {
  label: 'First administrator',
  helper: 'Invited when the institution is approved',
  fields: [
    'adminEmail',
    'adminUsername',
    'adminDisplayName',
    'adminPhone',
    'adminSendApplicationInvite',
  ],
};
/** BG-14: amending a draft the platform keeps no first administrator for (no bootstrap record),
 * whose `amendDraft` would discard one: the step says so and asks nothing. */
const NO_ADMINISTRATOR: DraftStep = {
  label: ADMINISTRATOR.label,
  helper: 'None kept for this draft',
  fields: [],
  note: "The platform keeps no draft administrator for this institution, so there's none to change here.",
};
const SETTINGS: DraftStep = {
  label: 'Initial settings',
  helper: 'Optional settings stored with the draft',
  fields: ['defaultTimezoneSetting', 'auditRetentionDays'],
};
const REVIEW: DraftStep = {
  label: 'Review',
  helper: 'Check everything before you save',
  fields: [],
};

const CREATE_STEPS: readonly DraftStep[] = [INSTITUTION, ADMINISTRATOR, SETTINGS, REVIEW];
// Amend refuses settings (a non-empty `initial_settings` is a 422), so it never asks for them; it
// applies a business date (BG-14).
const AMEND_STEPS: readonly DraftStep[] = [INSTITUTION, ADMINISTRATOR, REVIEW];
const AMEND_STEPS_WITHOUT_ADMINISTRATOR: readonly DraftStep[] = [
  INSTITUTION,
  NO_ADMINISTRATOR,
  REVIEW,
];
// Module constants, so the failure effect that applies field errors sees a stable list.
const CREATE_FIELDS = CREATE_STEPS.flatMap((step) => step.fields);
const AMEND_FIELDS = AMEND_STEPS.flatMap((step) => step.fields);
const AMEND_FIELDS_WITHOUT_ADMINISTRATOR = AMEND_STEPS_WITHOUT_ADMINISTRATOR.flatMap(
  (step) => step.fields,
);

const LABELS: Record<FieldName, string> = {
  tenantCode: 'Tenant code',
  displayName: 'Display name',
  legalName: 'Legal name',
  registrationNumber: 'Registration number',
  countryCode: 'Country',
  baseCurrencyCode: 'Base currency',
  timezone: 'Timezone',
  regulatoryPackCode: 'Regulatory pack',
  businessDate: 'First business date',
  adminEmail: 'Email',
  adminUsername: 'Username',
  adminDisplayName: 'Full name',
  adminPhone: 'Phone',
  adminSendApplicationInvite: 'Send application invite',
  defaultTimezoneSetting: 'Default timezone setting',
  auditRetentionDays: 'Audit retention (days)',
};

/** Field groups stay a readable width on a wide screen, as the branch and role forms do; the
 * Stepper and the review cards keep the full width. */
const FIELD_GROUP = { maxWidth: 640, display: 'grid', gap: 4.5 } as const;

// Mirrors ReasonDialog's and 08's draft form: never `caught.message`.
const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

const firstStepWith = (steps: readonly DraftStep[], invalid: (name: FieldName) => boolean) =>
  steps.findIndex((step) => step.fields.some(invalid));

const COUNTRY_FIXED =
  "Fixed: this draft has a regulatory pack, and its packs can't be listed here to change it.";

/**
 * What stops Continue about the pack, or `null`. This UI requires a pack for a country that has
 * some (the platform requires one only at submission); a failed or forbidden read never blocks,
 * except on an amend whose Country moved away from its stored pack (`storedCountry`, its name): that
 * draft's pack must be chosen again, so the text points to Retry or back to the stored country.
 */
function packBlocking(
  status: PackStatus,
  value: string,
  retired: boolean,
  storedCountry: string | null,
): string | null {
  if (status.kind === 'no-country') return null;
  if (status.kind === 'loading') return 'Packs are still loading';
  if (storedCountry !== null && value === '') {
    if (status.kind === 'failed') {
      return `Retry the packs for this country, or change Country back to ${storedCountry}.`;
    }
    if (status.kind === 'no-access') {
      return `Change Country back to ${storedCountry}: its regulatory pack is kept.`;
    }
  }
  if (status.kind === 'no-access' || status.kind === 'failed') return null;
  if (retired) return 'The pack is no longer available; choose another';
  if (status.options.length === 0) return 'No regulatory pack is active for this country.';
  return value === '' ? 'Choose a regulatory pack.' : null;
}

interface OptionFieldProps {
  control: Control<TenantDraftValues>;
  trigger: UseFormTrigger<TenantDraftValues>;
  name: OptionName;
  options: readonly TenantOption[];
  required?: boolean;
  hint?: string;
  /** Fixed by the wizard (amend's country under a stored pack it can't list). */
  readOnly?: boolean;
  /** Called once a choice is stored, for a choice that changes another field. */
  onChoose?: (value: string) => void;
}

/** A choice from the server-built list, so SSR and hydration render the same options. */
function OptionField({
  control,
  trigger,
  name,
  options,
  required = false,
  hint,
  readOnly = false,
  onChoose,
}: OptionFieldProps) {
  return (
    <Controller
      name={name}
      control={control}
      render={({ field, fieldState }) => (
        <Autocomplete
          options={options}
          value={options.find((option) => option.value === field.value) ?? null}
          readOnly={readOnly}
          onChange={(_event, option) => {
            field.onChange(option?.value ?? '');
            onChoose?.(option?.value ?? '');
            // A choice is final, so validate it now: a refusal's error clears with the fix. The
            // form validates on Continue, not on blur, so nothing shifts under a click.
            void trigger(name);
          }}
          getOptionLabel={(option) => option.label}
          isOptionEqualToValue={(option, selected) => option.value === selected.value}
          renderInput={(params) => (
            <TextField
              {...params}
              label={LABELS[name]}
              required={required}
              inputRef={field.ref}
              onBlur={field.onBlur}
              error={Boolean(fieldState.error)}
              helperText={fieldState.error?.message ?? hint}
            />
          )}
        />
      )}
    />
  );
}

const labelOf = (options: readonly TenantOption[], value: string) =>
  options.find((option) => option.value === value)?.label ?? value;

/** An optional answer left empty: muted and regular weight, so a gap doesn't read as a value. */
const NOT_SET = (
  <Typography component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>
    Not set
  </Typography>
);

interface TenantDraftReviewProps {
  values: TenantDraftValues;
  options: TenantFormOptions;
  /** The Country's packs the wizard holds, for the chosen pack's name. */
  packOptions: readonly TenantOption[];
  steps: readonly DraftStep[];
  /** An empty business date keeps the draft's on amend, rather than taking today's. */
  amend: boolean;
  /** A save in flight: Edit would move the wizard under it. */
  pending: boolean;
  onEdit: (step: number) => void;
}

/** The review step: every answer by step, each step with a way back to it. */
function TenantDraftReview({
  values,
  options,
  packOptions,
  steps,
  amend,
  pending,
  onEdit,
}: TenantDraftReviewProps) {
  const businessDate = isoToBusinessDate(values.businessDate);
  const shown: Record<FieldName, ReactNode> = {
    tenantCode: values.tenantCode,
    displayName: values.displayName,
    legalName: values.legalName || NOT_SET,
    registrationNumber: values.registrationNumber || NOT_SET,
    countryCode: labelOf(options.countries, values.countryCode),
    baseCurrencyCode: labelOf(options.currencies, values.baseCurrencyCode),
    timezone: values.timezone,
    regulatoryPackCode: values.regulatoryPackCode
      ? labelOf(packOptions, values.regulatoryPackCode)
      : NOT_SET,
    businessDate: businessDate
      ? formatBusinessDate(businessDate, 'short')
      : amend
        ? 'Unchanged'
        : "Today in the institution's timezone",
    adminEmail: values.adminEmail,
    adminUsername: values.adminUsername,
    adminDisplayName: values.adminDisplayName,
    adminPhone: values.adminPhone,
    adminSendApplicationInvite: values.adminSendApplicationInvite === 'true' ? 'Yes' : 'No',
    defaultTimezoneSetting: values.defaultTimezoneSetting || NOT_SET,
    auditRetentionDays: values.auditRetentionDays
      ? String(Number(values.auditRetentionDays))
      : NOT_SET,
  };
  return (
    <>
      {steps.slice(0, -1).map((step, index) => (
        <SectionCard
          key={step.label}
          title={step.label}
          headingLevel="h3"
          actions={
            // A step with nothing to answer has nothing to edit.
            step.note === undefined ? (
              <Button
                size="small"
                aria-label={`Edit ${step.label.toLowerCase()}`}
                disabled={pending}
                onClick={() => {
                  onEdit(index);
                }}
              >
                Edit
              </Button>
            ) : undefined
          }
        >
          {step.note === undefined ? (
            <DescriptionList
              columns={1}
              items={step.fields.map((name) => ({ label: LABELS[name], value: shown[name] }))}
            />
          ) : (
            <Typography sx={{ color: 'text.secondary' }}>{step.note}</Typography>
          )}
        </SectionCard>
      ))}
    </>
  );
}

interface TenantDraftWizardProps {
  /** Amend when set: three steps, the code read-only. Create otherwise. */
  tenantId?: string;
  /** Amend only: the platform keeps no first administrator for this draft (its detail's `admin` is
   * `null`), so the administrator step says so, asks nothing and sends no `admin` (BG-14). */
  withoutAdministrator?: boolean;
  /** Create's empty draft, or the draft amend starts from (`tenantAmendDefaults`), which amend
   * compares the answers with to send only what changed (BG-14). */
  defaults: TenantDraftValues;
  options: TenantFormOptions;
  /** Whether this user may list regulatory packs (`regulatory_pack.view`). Without it the pack is
   * optional and noted; a stored pack shows read-only, and Country is fixed under it. */
  canReadPacks: boolean;
  /** Amend only: the stored Country's packs, read on the server by the page. Absent when the user
   * cannot read packs. */
  initialPacks?: PackLookup;
  /** I2: the organisation the page rendered for, appended to the submit. */
  contextOrganisationId?: string;
}

/**
 * Create tenant draft (spec §11.1) and amend: one React Hook Form across `WizardForm`'s steps.
 * Continue validates the step's own fields; Review submits them with the key minted on mount, so a
 * retry after a failure replays (spec §6.4). Amend starts pre-filled from the draft and submits
 * only what changed (`changedTenantFields`, BG-14). A server field error returns to its step.
 */
export function TenantDraftWizard({
  tenantId,
  withoutAdministrator = false,
  defaults,
  options,
  canReadPacks,
  initialPacks,
  contextOrganisationId,
}: TenantDraftWizardProps) {
  const amend = tenantId !== undefined;
  const noAdministrator = amend && withoutAdministrator;
  const [steps, fields] = amend
    ? noAdministrator
      ? [AMEND_STEPS_WITHOUT_ADMINISTRATOR, AMEND_FIELDS_WITHOUT_ADMINISTRATOR]
      : [AMEND_STEPS, AMEND_FIELDS]
    : [CREATE_STEPS, CREATE_FIELDS];
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [active, setActive] = useState(0);
  // After a refused Continue: the step's error summary.
  const [attempted, setAttempted] = useState(false);
  // A failure's Alert stays until the user moves to another step.
  const [failureShown, setFailureShown] = useState(false);
  const failureRef = useRef<HTMLDivElement>(null);
  const {
    control,
    register,
    handleSubmit,
    trigger,
    getValues,
    setError,
    setFocus,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm<TenantDraftValues>({
    resolver: zodResolver(
      noAdministrator ? tenantDraftWithoutAdministratorSchema : tenantDraftSchema,
    ),
    defaultValues: defaults,
  });
  useUnsavedForm(control);
  // The Country's packs: requested from the Country's change handler (never an effect), see
  // useCountryPacks. The page's stored-country answer (amend) is the starting view.
  const { view, request } = useCountryPacks({
    country: defaults.countryCode,
    lookup: initialPacks,
  });
  const country = useWatch({ control, name: 'countryCode' });
  const packValue = useWatch({ control, name: 'regulatoryPackCode' });
  const packStatus = packStatusOf(canReadPacks, country, view);
  const packOptions = packStatus.kind === 'ready' ? packStatus.options : [];
  // The stored pack, when the Country's list no longer offers it: it must be replaced. A capped list
  // (`more`) can't show that, so the platform's submission check is left to judge it.
  const retired =
    packStatus.kind === 'ready' &&
    !packStatus.more &&
    packValue !== '' &&
    !packOptions.some((option) => option.value === packValue);
  // A stored pack the user can't list keeps its Country fixed: a forbidden list is the same case.
  const hasStoredPack = amend && defaults.regulatoryPackCode !== '';
  const countryLocked = hasStoredPack && (!canReadPacks || initialPacks?.kind === 'forbidden');
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await (amend ? amendTenantDraft : createTenantDraft)(previous, formData);
      } catch (caught) {
        // Success is the action's redirect(), which must keep propagating (07's I1).
        unstable_rethrow(caught);
        return {
          ok: false,
          formError: SUBMIT_FAILED,
          fieldErrors: {},
          code: 'network_error',
          requestId: null,
        };
      }
    },
    null,
  );
  const failure = state && !state.ok ? state : null;

  // React's "previous value" pattern (as ListToolbar's search): a new failure moves the wizard to
  // the first step holding one of its field errors in the same render, never from an effect.
  const [seenFailure, setSeenFailure] = useState(failure);
  if (failure !== seenFailure) {
    setSeenFailure(failure);
    if (failure) {
      const target = firstStepWith(steps, (name) => failure.fieldErrors[name] !== undefined);
      if (target !== -1) setActive(target);
      setAttempted(false);
      setFailureShown(true);
    }
  }

  // From an effect, as in 08's draft form: RHF's setError commits outside the action's transition.
  // With no field to take focus, the Alert does, so the failure isn't lost.
  useEffect(() => {
    if (!failure) return;
    applyFieldErrors(setError, failure.fieldErrors, fields);
    if (!fields.some((name) => failure.fieldErrors[name] !== undefined)) {
      failureRef.current?.focus();
    }
  }, [failure, setError, fields]);

  const goTo = (step: number) => {
    setActive(step);
    setAttempted(false);
    setFailureShown(false);
  };
  const current = steps[active] ?? REVIEW;
  const onReview = active === steps.length - 1;
  // What stops Continue about the pack, on the step that holds it; a retired stored pack shows at once.
  // An amend whose Country moved away from its stored pack, and has no new pack, names the stored
  // country (the text's way back) whatever the read did.
  const storedCountry =
    hasStoredPack && country !== defaults.countryCode
      ? labelOf(options.countries, defaults.countryCode)
      : null;
  const packBlock = current.fields.includes('regulatoryPackCode')
    ? packBlocking(packStatus, packValue, retired, storedCountry)
    : null;
  const packShown = packBlock !== null && (attempted || retired) ? packBlock : null;

  // A country change clears the pack; returning to the stored country restores the stored pack.
  const onCountryChosen = (next: string) => {
    clearErrors('regulatoryPackCode');
    setValue(
      'regulatoryPackCode',
      amend && next === defaults.countryCode ? defaults.regulatoryPackCode : '',
    );
    if (canReadPacks && next !== '') request(next);
  };

  const onValid = (values: TenantDraftValues) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    if (tenantId !== undefined) formData.set('tenantId', tenantId);
    const sent = amend
      ? changedTenantFields(defaults, values)
      : Object.fromEntries(fields.map((name) => [name, values[name]]));
    for (const [name, value] of Object.entries(sent)) formData.set(name, value);
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };

  // Defensive: Continue validated every step, so this only catches a value changed since.
  const onInvalid = (invalid: FieldErrors<TenantDraftValues>) => {
    const target = firstStepWith(steps, (name) => invalid[name] !== undefined);
    goTo(target === -1 ? 0 : target);
    setAttempted(true);
  };

  const onSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    if (onReview) {
      void handleSubmit(onValid, onInvalid)(event);
      return;
    }
    event.preventDefault();
    void trigger([...current.fields], { shouldFocus: true }).then((valid) => {
      if (valid && packBlock === null) {
        goTo(active + 1);
        return;
      }
      setAttempted(true);
      // Only the pack blocks: focus it when a choice can be made there, else the Country it depends on.
      if (valid) {
        if (packStatus.kind === 'ready') setFocus('regulatoryPackCode');
        else setFocus('countryCode');
      }
    });
  };

  // An error clears as soon as its field is fixed, not on the blur that follows: that blur can be
  // the click on Continue, and the summary leaving would shift the page under the pointer.
  const text = (name: FieldName, hint?: string) => ({
    ...register(name, {
      onChange: () => {
        if (errors[name] !== undefined) void trigger(name);
      },
    }),
    label: LABELS[name],
    error: errors[name] !== undefined,
    helperText: errors[name]?.message ?? hint,
  });
  const stepErrors = attempted
    ? current.fields.filter((name) =>
        name === 'regulatoryPackCode'
          ? packShown !== null || errors[name] !== undefined
          : errors[name] !== undefined,
      )
    : [];
  const visibleFailure = failureShown && !pending ? failure : null;
  const values = onReview ? getValues() : null;

  return (
    <WizardForm
      label={amend ? 'Amend tenant draft' : 'Create tenant draft'}
      steps={steps}
      active={active}
      onSubmit={onSubmit}
      onBack={() => {
        goTo(active - 1);
      }}
      cancelHref={amend ? `/platform-admin/tenants/${tenantId}` : '/platform-admin/tenants'}
      submitLabel={amend ? 'Save draft' : 'Create draft'}
      pending={pending}
      alerts={
        visibleFailure || stepErrors.length > 0 ? (
          <>
            {visibleFailure && (
              <Alert ref={failureRef} tabIndex={-1} severity="error">
                {visibleFailure.formError}
                {visibleFailure.requestId && ` Reference: ${visibleFailure.requestId}`}
              </Alert>
            )}
            {stepErrors.length > 0 && (
              <Alert severity="error">
                {`Check these fields: ${stepErrors.map((name) => LABELS[name]).join(', ')}.`}
              </Alert>
            )}
          </>
        ) : undefined
      }
    >
      {current.label === INSTITUTION.label && (
        <Box sx={FIELD_GROUP}>
          <TextField
            required
            {...text(
              'tenantCode',
              amend
                ? "The code can't be changed."
                : 'Lowercase letters, digits or hyphens, 3–32 characters.',
            )}
            slotProps={{
              htmlInput: {
                maxLength: 32,
                spellCheck: false,
                autoCapitalize: 'none',
                readOnly: amend,
              },
            }}
          />
          <TextField
            required
            {...text('displayName')}
            slotProps={{ htmlInput: { maxLength: 100 } }}
          />
          <TextField
            {...text('legalName', 'Optional.')}
            slotProps={{ htmlInput: { maxLength: 100 } }}
          />
          <TextField
            {...text('registrationNumber', 'Optional.')}
            slotProps={{ htmlInput: { maxLength: 50 } }}
          />
          <OptionField
            control={control}
            trigger={trigger}
            name="countryCode"
            options={options.countries}
            required
            readOnly={countryLocked}
            hint={countryLocked ? COUNTRY_FIXED : undefined}
            onChoose={onCountryChosen}
          />
          <OptionField
            control={control}
            trigger={trigger}
            name="baseCurrencyCode"
            options={options.currencies}
            required
          />
          <OptionField
            control={control}
            trigger={trigger}
            name="timezone"
            options={options.timeZones}
            required
          />
          <TenantPackField
            control={control}
            trigger={trigger}
            status={packStatus}
            blocked={packShown}
            retrying={view.retry === true}
            onRetry={() => {
              request(country, { retry: true });
            }}
          />
          <TextField
            type="date"
            {...text(
              'businessDate',
              amend
                ? // The platform applies one but doesn't return it, so it can't be shown here.
                  "Optional. Leave it empty to keep the draft's date, or today in the institution's timezone at approval if it has none."
                : "Optional. Defaults to today in the institution's timezone.",
            )}
            slotProps={{ inputLabel: { shrink: true } }}
          />
        </Box>
      )}
      {current.note !== undefined && <Alert severity="info">{current.note}</Alert>}
      {current === ADMINISTRATOR && (
        <Box sx={FIELD_GROUP}>
          <TextField required type="email" autoComplete="off" {...text('adminEmail')} />
          <TextField
            required
            autoComplete="off"
            {...text(
              'adminUsername',
              'Letters, digits, dots, underscores or hyphens, 3–50 characters.',
            )}
            slotProps={{ htmlInput: { maxLength: 50, spellCheck: false, autoCapitalize: 'none' } }}
          />
          <TextField
            required
            autoComplete="off"
            {...text('adminDisplayName')}
            slotProps={{ htmlInput: { maxLength: 100 } }}
          />
          <Controller
            name="adminPhone"
            control={control}
            render={({ field }) => (
              <PhoneField
                required
                label={LABELS.adminPhone}
                country={country}
                value={field.value}
                onChange={(value) => {
                  field.onChange(value);
                  if (errors.adminPhone !== undefined) void trigger('adminPhone');
                }}
                onBlur={field.onBlur}
                inputRef={field.ref}
                error={errors.adminPhone !== undefined}
                helperText={errors.adminPhone?.message}
              />
            )}
          />
          <Controller
            name="adminSendApplicationInvite"
            control={control}
            render={({ field }) => (
              <FormControlLabel
                label={LABELS.adminSendApplicationInvite}
                control={
                  <Checkbox
                    checked={field.value === 'true'}
                    onChange={(_event, checked) => {
                      field.onChange(checked ? 'true' : 'false');
                    }}
                    onBlur={field.onBlur}
                  />
                }
              />
            )}
          />
        </Box>
      )}
      {current.label === SETTINGS.label && (
        <Box sx={FIELD_GROUP}>
          <Alert severity="info">
            Base currency always follows the institution&apos;s currency. Maker-checker and
            automatic business date advance are set by the institution&apos;s administrators, on its
            Settings page.
          </Alert>
          <OptionField
            control={control}
            trigger={trigger}
            name="defaultTimezoneSetting"
            options={options.timeZones}
            hint="Optional."
          />
          <TextField
            {...text(
              'auditRetentionDays',
              'Optional. 2555 to 36500 days; unset keeps audit events for good.',
            )}
            slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 5 } }}
          />
        </Box>
      )}
      {values && (
        <>
          <TenantDraftReview
            values={values}
            options={options}
            packOptions={packOptions}
            steps={steps}
            amend={amend}
            pending={pending}
            onEdit={goTo}
          />
          <Alert severity="info">
            {amend
              ? "Saving keeps anything you didn't change."
              : 'Saving creates a draft. Nothing is provisioned until a different platform administrator approves it.'}
          </Alert>
        </>
      )}
    </WizardForm>
  );
}
