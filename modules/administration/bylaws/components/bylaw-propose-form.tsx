'use client';

import {
  Fragment,
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type SyntheticEvent,
} from 'react';
import { unstable_rethrow } from 'next/navigation';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormGroup from '@mui/material/FormGroup';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import { Controller, useForm, type FieldErrors } from 'react-hook-form';
import { DescriptionList } from '@/components/data-display/description-list';
import { SectionCard } from '@/components/data-display/section-card';
import { WizardForm, type WizardStep } from '@/components/data-display/wizard-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import type { ActionResult, FormAction } from '@/lib/api/action-result';
import { applyFieldErrors } from '@/lib/apply-field-errors';
import { isoToBusinessDate } from '@/lib/business-date';
import { formatBusinessDate } from '@/lib/format';
import { proposeBylaws } from '../bylaw-actions';
import { MEMBER_TYPES, type BylawParameters } from '../bylaw-contract';
import {
  bylawFormDefaults,
  bylawFormSchema,
  bylawParametersOf,
  MAX_BUILDUP_MONTHS,
  MAX_DORMANCY_MONTHS,
  MAX_LOAN_MEMBERSHIP_MONTHS,
  MAX_NOTICE_DAYS,
  MAX_WITHDRAWAL_NOTICE_DAYS,
  NOTICE_FIELDS,
  PRIORITY_FIELDS,
  type BylawFormValues,
} from '../bylaw-form-rules';
import {
  BYLAW_LABELS,
  DEFAULT_ORDER,
  depositItems,
  DIVIDEND_BASIS_LABELS,
  DIVIDEND_ELIGIBILITY_LABELS,
  EXCESS_ROUTE_LABELS,
  INTEREST_BASIS_LABELS,
  INTEREST_ROUTE_LABELS,
  INTEREST_SOURCE_LABELS,
  loanItems,
  MEMBER_TYPE_LABELS,
  membershipItems,
  OBLIGATION_LABELS,
  paymentItems,
  PAYOUT_ROUTE_LABELS,
  shareItems,
} from '../bylaw-rules';

type FieldName = keyof BylawFormValues;

const MEMBERSHIP = {
  label: 'Membership',
  helper: 'When they start, and who may join and leave',
  fields: [
    'effectiveFrom',
    'entranceFee',
    'exitNoticeDays',
    'dormancyMonths',
    'allowedMemberTypes',
  ],
} as const;
const SHARES = {
  label: 'Shares and dividends',
  helper: 'Optional: state what your by-laws say',
  fields: [
    'minimumShareCapital',
    'shareBuildupMonths',
    'dividendBasis',
    'dividendEligibility',
    'dividendDeductsShareArrears',
    'dividendDefaultPayoutRoute',
  ],
} as const;
const PAYMENTS = {
  label: 'Payments',
  helper: "Optional: how a member's money is used",
  fields: [...PRIORITY_FIELDS, 'excessMoneyRoute', 'chequeBounceFee'],
} as const;
const DEPOSITS = {
  label: 'Deposits and savings',
  helper: 'Optional: monthly deposits, their interest, and notice',
  fields: [
    'minimumMonthlyDeposit',
    'depositInterestBasis',
    'depositInterestSource',
    'depositInterestRoute',
    ...NOTICE_FIELDS,
  ],
} as const;
const LOANS = {
  label: 'Loans',
  helper: 'Optional: rules for every loan, whatever the product',
  fields: [
    'loanDepositMultiple',
    'loanMinimumNetPayPercent',
    'loanMinimumMembershipMonths',
    'loanMinimumShareCapital',
  ],
} as const;
const REVIEW = { label: 'Review', helper: 'Check everything before you propose', fields: [] };

const STEPS: readonly (WizardStep & { fields: readonly FieldName[] })[] = [
  MEMBERSHIP,
  SHARES,
  PAYMENTS,
  DEPOSITS,
  LOANS,
  REVIEW,
];
const FIELDS: readonly FieldName[] = STEPS.flatMap((step) => step.fields);
const FIELD_GROUP = { maxWidth: 640, display: 'grid', gap: 4 } as const;

const SUBMIT_FAILED =
  "We couldn't confirm this change. Try again; it's safe to retry. If it keeps failing, reload the page.";

const stepWith = (invalid: (name: FieldName) => boolean) =>
  STEPS.findIndex((step) => step.fields.some(invalid));

export interface BylawProposeFormProps {
  /** The institution's functional currency: shown, never typed (the platform checks it). */
  currencyCode: string;
  /** The approved version's values, which the form opens on; `null` for a first version. */
  current: BylawParameters | null;
  /** The approved version's start, as read: the new one starts after it. */
  startsAfter: string | null;
  /** The organisation the page rendered for: sent so a stale submit is refused. */
  contextOrganisationId?: string;
  action?: FormAction;
}

/**
 * Proposes a whole by-law version, in steps: the membership values, those about shares and
 * dividends, payments, deposits and savings, and loans, and a review. One idempotency key per mount, so a retry after a failure replays. A
 * success opens the new version's record; a refused field reopens its step.
 */
export function BylawProposeForm({
  currencyCode,
  current,
  startsAfter,
  contextOrganisationId,
  action = proposeBylaws,
}: BylawProposeFormProps) {
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [active, setActive] = useState(0);
  const {
    control,
    register,
    handleSubmit,
    trigger,
    getValues,
    setError,
    formState: { errors },
  } = useForm<BylawFormValues>({
    resolver: zodResolver(bylawFormSchema(currencyCode)),
    defaultValues: bylawFormDefaults(current),
  });
  useUnsavedForm(control);
  const failureRef = useRef<HTMLDivElement>(null);
  const [state, formAction, pending] = useActionState<ActionResult | null, FormData>(
    async (previous, formData) => {
      try {
        return await action(previous, formData);
      } catch (caught) {
        // The success path is a redirect(), which must keep propagating (AGENTS.md, I1).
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

  // React's "previous value" pattern, as in the tenant draft wizard: the refused field's step is on
  // the page before the effect below gives that field the focus.
  const [seenFailure, setSeenFailure] = useState(failure);
  if (failure !== seenFailure) {
    setSeenFailure(failure);
    const target = stepWith((name) => failure?.fieldErrors[name] !== undefined);
    if (target !== -1) setActive(target);
  }
  useEffect(() => {
    if (!failure) return;
    applyFieldErrors(setError, failure.fieldErrors, FIELDS);
    if (!FIELDS.some((name) => failure.fieldErrors[name] !== undefined)) {
      failureRef.current?.focus();
    }
  }, [failure, setError]);

  const onValid = (values: BylawFormValues) => {
    const formData = new FormData();
    formData.set('idempotencyKey', idempotencyKey);
    formData.set('currencyCode', currencyCode);
    for (const name of FIELDS) formData.set(name, String(values[name]));
    if (contextOrganisationId) formData.set('contextOrganisationId', contextOrganisationId);
    startTransition(() => {
      formAction(formData);
    });
  };
  // Defensive: Continue checked every step, so this only catches a value changed since.
  const onInvalid = (invalid: FieldErrors<BylawFormValues>) => {
    setActive(
      Math.max(
        0,
        stepWith((name) => invalid[name] !== undefined),
      ),
    );
  };

  const step = STEPS[active] ?? REVIEW;
  const onReview = active === STEPS.length - 1;
  const onSubmit = (event: SyntheticEvent<HTMLFormElement>) => {
    if (onReview) {
      void handleSubmit(onValid, onInvalid)(event);
      return;
    }
    event.preventDefault();
    void trigger([...step.fields], { shouldFocus: true }).then((valid) => {
      if (valid) setActive(active + 1);
    });
  };

  const text = (name: Exclude<FieldName, 'allowedMemberTypes'>, hint: string, unit?: string) => ({
    // An error clears as soon as its field is fixed, not on the blur that can be the click on Continue.
    ...register(name, {
      onChange: () => {
        // Putting one half of the notice right can put the other right too.
        const notice = NOTICE_FIELDS.some((half) => half === name);
        if (notice && NOTICE_FIELDS.some((half) => errors[half])) void trigger(NOTICE_FIELDS);
        else if (errors[name]) void trigger(name);
      },
    }),
    label: unit ? `${BYLAW_LABELS[name]} (${unit})` : BYLAW_LABELS[name],
    error: Boolean(errors[name]),
    helperText: errors[name]?.message ?? hint,
  });
  const choice = (
    name:
      | 'dividendBasis'
      | 'dividendEligibility'
      | 'dividendDeductsShareArrears'
      | 'dividendDefaultPayoutRoute'
      | 'excessMoneyRoute'
      | 'depositInterestBasis'
      | 'depositInterestSource'
      | 'depositInterestRoute'
      | (typeof PRIORITY_FIELDS)[number],
    options: Record<string, string>,
    hint: string,
  ) => (
    <Controller
      name={name}
      control={control}
      render={({ field: { ref, onChange, ...field } }) => (
        <TextField
          select
          {...field}
          onChange={(event) => {
            onChange(event);
            // One place in the order can put another right, so all four are checked again.
            if (PRIORITY_FIELDS.some((place) => errors[place])) void trigger(PRIORITY_FIELDS);
          }}
          inputRef={ref}
          label={BYLAW_LABELS[name]}
          error={Boolean(errors[name])}
          helperText={errors[name]?.message ?? hint}
          slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
        >
          <MenuItem value="">Not stated</MenuItem>
          {Object.entries(options).map(([value, label]) => (
            <MenuItem key={value} value={value}>
              {label}
            </MenuItem>
          ))}
        </TextField>
      )}
    />
  );
  const highlighted = step.fields.filter((name) => errors[name]);
  const reviewed = onReview ? getValues() : null;
  const start = reviewed && isoToBusinessDate(reviewed.effectiveFrom);
  const stated = reviewed && bylawParametersOf(reviewed, currencyCode);

  return (
    <WizardForm
      label="Propose by-laws"
      steps={STEPS}
      active={active}
      onSubmit={onSubmit}
      onBack={() => {
        setActive(active - 1);
      }}
      cancelHref="/admin/bylaws"
      submitLabel="Propose by-laws"
      pending={pending}
      alerts={
        (failure && !pending) || highlighted.length > 0 ? (
          <>
            {failure && !pending && (
              <Alert ref={failureRef} tabIndex={-1} severity="error">
                {failure.formError}
                {failure.requestId && ` Reference: ${failure.requestId}`}
              </Alert>
            )}
            {highlighted.length > 0 && (
              <Alert severity="error">
                Check the highlighted fields:{' '}
                {highlighted.map((name) => BYLAW_LABELS[name]).join(', ')}.
              </Alert>
            )}
          </>
        ) : undefined
      }
    >
      {step.label === MEMBERSHIP.label && (
        <Box sx={FIELD_GROUP}>
          <TextField
            type="date"
            required
            {...text(
              'effectiveFrom',
              `From the business date to one year after it${startsAfter ? `, and after ${startsAfter}, when the approved version started` : ''}.`,
            )}
            slotProps={{ inputLabel: { shrink: true } }}
          />
          <TextField
            required
            {...text('entranceFee', 'What a person pays to join. Enter 0 for none.', currencyCode)}
            slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' } }}
          />
          <TextField
            required
            {...text(
              'exitNoticeDays',
              `The notice a member gives before leaving, from 0 to ${MAX_NOTICE_DAYS} days.`,
              'days',
            )}
            slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'off' } }}
          />
          <TextField
            required
            {...text(
              'dormancyMonths',
              `The time without activity before a member is dormant, from 1 to ${MAX_DORMANCY_MONTHS} months.`,
              'months',
            )}
            slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'off' } }}
          />
          <Controller
            name="allowedMemberTypes"
            control={control}
            render={({ field }) => (
              <FormControl
                component="fieldset"
                error={Boolean(errors.allowedMemberTypes)}
                aria-describedby="bylaw-member-types-help"
              >
                <FormLabel component="legend" required>
                  {BYLAW_LABELS.allowedMemberTypes}
                </FormLabel>
                <FormGroup>
                  {MEMBER_TYPES.map((type, index) => (
                    <FormControlLabel
                      key={type}
                      label={MEMBER_TYPE_LABELS[type]}
                      control={
                        <Checkbox
                          checked={field.value.includes(type)}
                          onBlur={field.onBlur}
                          slotProps={{ input: { ref: index === 0 ? field.ref : undefined } }}
                          onChange={(_event, checked) => {
                            // Kept in the platform's order, whatever order they were ticked in.
                            field.onChange(
                              MEMBER_TYPES.filter((other) =>
                                other === type ? checked : field.value.includes(other),
                              ),
                            );
                            if (errors.allowedMemberTypes) void trigger('allowedMemberTypes');
                          }}
                        />
                      }
                    />
                  ))}
                </FormGroup>
                <FormHelperText id="bylaw-member-types-help">
                  {errors.allowedMemberTypes?.message ?? 'Who the by-laws let join.'}
                </FormHelperText>
              </FormControl>
            )}
          />
        </Box>
      )}
      {step.label === SHARES.label && (
        <Box sx={FIELD_GROUP}>
          <TextField
            {...text(
              'minimumShareCapital',
              'The least every member holds in shares. Enter 0 for none, or leave it empty if your by-laws state nothing.',
              currencyCode,
            )}
            slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' } }}
          />
          <TextField
            {...text(
              'shareBuildupMonths',
              `The time a member has from their first payment to pay the minimum in full, from 0 to ${MAX_BUILDUP_MONTHS} months.`,
              'months',
            )}
            slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'off' } }}
          />
          {choice(
            'dividendBasis',
            DIVIDEND_BASIS_LABELS,
            'Needed before a dividend can be worked out.',
          )}
          {choice(
            'dividendEligibility',
            DIVIDEND_ELIGIBILITY_LABELS,
            'Needed before a dividend can be worked out.',
          )}
          {choice(
            'dividendDeductsShareArrears',
            { true: 'Yes', false: 'No' },
            "Whether a member's dividend first pays the shares they are behind with. Not stated means no.",
          )}
          {choice(
            'dividendDefaultPayoutRoute',
            PAYOUT_ROUTE_LABELS,
            'Unless the member chose otherwise. Not stated means it is kept until the member asks.',
          )}
        </Box>
      )}
      {step.label === PAYMENTS.label && (
        <Box sx={FIELD_GROUP}>
          {PRIORITY_FIELDS.map((name, index) => (
            <Fragment key={name}>
              {choice(
                name,
                OBLIGATION_LABELS,
                index === 0
                  ? `State all four, or none. Not stated means: ${DEFAULT_ORDER.toLowerCase()}.`
                  : '',
              )}
            </Fragment>
          ))}
          {choice(
            'excessMoneyRoute',
            EXCESS_ROUTE_LABELS,
            'What is left once nothing is due. It is held for a member who has no savings account, and when nothing is stated.',
          )}
          <TextField
            {...text(
              'chequeBounceFee',
              'What a member owes when their cheque is returned unpaid. Leave it empty for none.',
              currencyCode,
            )}
            slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' } }}
          />
        </Box>
      )}
      {step.label === DEPOSITS.label && (
        <Box sx={FIELD_GROUP}>
          <TextField
            {...text(
              'minimumMonthlyDeposit',
              'What every member pays into their member deposits each month, at least. A member may agree to more. Leave it empty for none.',
              currencyCode,
            )}
            slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' } }}
          />
          {choice(
            'depositInterestBasis',
            INTEREST_BASIS_LABELS,
            'Needed before interest on member deposits can be declared.',
          )}
          {choice(
            'depositInterestSource',
            INTEREST_SOURCE_LABELS,
            "Not stated means the year's costs.",
          )}
          {choice(
            'depositInterestRoute',
            INTEREST_ROUTE_LABELS,
            'Unless the member chose otherwise. Not stated means it is added to their deposits.',
          )}
          <TextField
            {...text(
              'withdrawalNoticeAbove',
              'A larger withdrawal of savings needs notice. State this and the days, or neither.',
              currencyCode,
            )}
            slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' } }}
          />
          <TextField
            {...text(
              'withdrawalNoticeDays',
              `How long before a larger withdrawal the member says so, from 1 to ${MAX_WITHDRAWAL_NOTICE_DAYS} days.`,
            )}
            slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'off' } }}
          />
        </Box>
      )}
      {step.label === LOANS.label && (
        <Box sx={FIELD_GROUP}>
          <TextField
            {...text(
              'loanDepositMultiple',
              'All that a member owes, against their member deposits. With 3, a member who has 100,000 in deposits may owe up to 300,000. Savings never count.',
            )}
            slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' } }}
          />
          <TextField
            {...text(
              'loanMinimumNetPayPercent',
              "The part of a member's pay that must be left after every deduction and instalment, this loan included.",
              '%',
            )}
            slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' } }}
          />
          <TextField
            {...text(
              'loanMinimumMembershipMonths',
              `How long someone has been a member before they can borrow, from 1 to ${MAX_LOAN_MEMBERSHIP_MONTHS} months.`,
              'months',
            )}
            slotProps={{ htmlInput: { inputMode: 'numeric', autoComplete: 'off' } }}
          />
          <TextField
            {...text(
              'loanMinimumShareCapital',
              'What a member holds in shares before they can borrow.',
              currencyCode,
            )}
            slotProps={{ htmlInput: { inputMode: 'decimal', autoComplete: 'off' } }}
          />
          <Alert severity="info">
            A loan product may be stricter than these, never looser. A field left empty sets no rule
            for the whole institution.
          </Alert>
        </Box>
      )}
      {stated && (
        <>
          {[
            {
              step: MEMBERSHIP,
              items: [
                {
                  label: BYLAW_LABELS.effectiveFrom,
                  value: start ? formatBusinessDate(start, 'short') : '',
                },
                ...membershipItems(stated),
              ],
            },
            { step: SHARES, items: shareItems(stated) },
            { step: PAYMENTS, items: paymentItems(stated) },
            { step: DEPOSITS, items: depositItems(stated) },
            { step: LOANS, items: loanItems(stated) },
          ].map(({ step: { label }, items }, index) => (
            <SectionCard
              key={label}
              title={label}
              headingLevel="h3"
              actions={
                <Button
                  size="small"
                  aria-label={`Edit ${label.toLowerCase()}`}
                  disabled={pending}
                  onClick={() => {
                    setActive(index);
                  }}
                >
                  Edit
                </Button>
              }
            >
              <DescriptionList columns={1} items={items} />
            </SectionCard>
          ))}
          <Alert severity="info">
            A second person approves these by-laws before they take effect.
          </Alert>
        </>
      )}
    </WizardForm>
  );
}
