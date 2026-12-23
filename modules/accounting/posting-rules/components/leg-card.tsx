'use client';

import { useId } from 'react';
import {
  Controller,
  useWatch,
  type Control,
  type FieldPath,
  type UseFormSetValue,
  type UseFormTrigger,
} from 'react-hook-form';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { shortId } from '@/lib/format';
import { ACCOUNT_ROLES, type AccountRole } from '../../mapping-sets/account-roles';
import { canHoldLeg, legAccountLabel, type LegAccount } from '../leg-accounts';
import type { VersionFormValues } from '../version-form-schema';

const ROLES: readonly AccountRole[] = ACCOUNT_ROLES;

/** A stored account whose read failed: only its id is known. */
type AccountChoice = LegAccount | { id: string; unread: true };

const UNREAD = "We couldn't read this account. It's kept as it is unless you choose another.";

const FIELDS = {
  display: 'grid',
  gap: 3,
  gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' },
} as const;

type TextName = 'amountSource' | 'percentage' | 'narrative';
type ChoiceName = 'kind' | 'side' | 'target' | 'accountRole';
type FlagName = 'isResidual' | 'settlesAtCarrying';

interface LegCardProps {
  control: Control<VersionFormValues>;
  setValue: UseFormSetValue<VersionFormValues>;
  trigger: UseFormTrigger<VersionFormValues>;
  index: number;
  accounts: readonly LegAccount[];
  removable: boolean;
  onRemove: () => void;
}

/** One leg. Its kind decides the fields: a rounding leg has an account and a narrative only. */
export function LegCard({
  control,
  setValue,
  trigger,
  index,
  accounts,
  removable,
  onRemove,
}: LegCardProps) {
  const headingId = useId();
  const leg = useWatch({ control, name: `legs.${index}` });
  const rounding = leg.kind === 'ROUNDING';
  const byRole = !rounding && leg.target === 'ROLE';
  const role = ROLES.find((candidate) => candidate.value === leg.accountRole);
  const path = <Name extends string>(name: Name) => `legs.${index}.${name}` as const;

  const text = (
    name: TextName,
    label: string,
    help: string,
    required = false,
    disabled = false,
  ) => (
    <Controller
      name={path(name)}
      control={control}
      render={({ field, fieldState }) => (
        <TextField
          label={label}
          required={required}
          disabled={disabled}
          value={field.value}
          onChange={field.onChange}
          onBlur={field.onBlur}
          inputRef={field.ref}
          error={!disabled && Boolean(fieldState.error)}
          helperText={(disabled ? undefined : fieldState.error?.message) ?? help}
          slotProps={{
            htmlInput: {
              maxLength: name === 'narrative' ? 200 : name === 'percentage' ? 10 : 64,
              inputMode: name === 'percentage' ? 'decimal' : undefined,
              spellCheck: name === 'narrative' ? undefined : false,
            },
          }}
        />
      )}
    />
  );

  const choice = (
    name: ChoiceName,
    label: string,
    options: readonly { value: string; label: string }[],
    help?: string,
  ) => (
    <Controller
      name={path(name)}
      control={control}
      render={({ field, fieldState }) => (
        <TextField
          select
          label={label}
          required={name === 'accountRole'}
          value={field.value}
          onChange={(event) => {
            field.onChange(event);
            if (name === 'accountRole') void trigger(path(name));
          }}
          onBlur={field.onBlur}
          inputRef={field.ref}
          error={Boolean(fieldState.error)}
          helperText={fieldState.error?.message ?? help}
        >
          {options.map((option) => (
            <MenuItem key={option.value} value={option.value}>
              {option.label}
            </MenuItem>
          ))}
        </TextField>
      )}
    />
  );

  const flag = (name: FlagName, label: string, help: string) => (
    <Controller
      name={path(name)}
      control={control}
      render={({ field, fieldState }) => (
        <Box>
          <FormControlLabel
            label={label}
            control={
              <Checkbox
                checked={field.value}
                onChange={(event) => {
                  field.onChange(event.target.checked);
                }}
                onBlur={field.onBlur}
                slotProps={{
                  input: {
                    ref: field.ref,
                    'aria-describedby': `${headingId}-${name}`,
                    'aria-invalid': fieldState.error ? true : undefined,
                  },
                }}
              />
            }
          />
          <FormHelperText
            sx={{ mt: 0 }}
            id={`${headingId}-${name}`}
            error={Boolean(fieldState.error)}
          >
            {fieldState.error?.message ?? help}
          </FormHelperText>
        </Box>
      )}
    />
  );

  const suitable = accounts.filter((account) => canHoldLeg(account, leg.kind));
  const accountPath: FieldPath<VersionFormValues> = path('accountId');
  const account = (
    <Controller
      name={path('accountId')}
      control={control}
      render={({ field, fieldState }) => {
        const found = accounts.find((candidate) => candidate.id === field.value);
        const unsuitable = found !== undefined && !canHoldLeg(found, leg.kind);
        const unread = found === undefined && field.value !== '';
        const chosen: AccountChoice | null =
          found ?? (unread ? { id: field.value, unread: true } : null);
        const message =
          fieldState.error?.message ??
          (unsuitable ? "This leg can't post to this account. Choose another." : undefined);
        return (
          <Autocomplete<AccountChoice>
            options={chosen && (unsuitable || unread) ? [chosen, ...suitable] : suitable}
            value={chosen}
            onChange={(_event, next) => {
              field.onChange(next?.id ?? '');
              // The flag belongs to the balance of the account it was set on.
              setValue(path('settlesAtCarrying'), false);
              void trigger(accountPath);
            }}
            getOptionLabel={(option) =>
              'unread' in option ? `Account ${shortId(option.id)}` : legAccountLabel(option)
            }
            getOptionDisabled={(option) => 'unread' in option || !canHoldLeg(option, leg.kind)}
            isOptionEqualToValue={(option, selected) => option.id === selected.id}
            noOptionsText={
              rounding
                ? 'No active account is designated for FX rounding. Set one up in the chart of accounts.'
                : 'No account matches.'
            }
            renderInput={(params) => (
              <TextField
                {...params}
                label="Account"
                required
                inputRef={field.ref}
                onBlur={field.onBlur}
                error={message !== undefined}
                helperText={
                  message ?? (unread ? UNREAD : rounding ? 'Your FX rounding account.' : undefined)
                }
              />
            )}
          />
        );
      }}
    />
  );

  return (
    <Box
      role="group"
      aria-labelledby={headingId}
      sx={{ display: 'grid', gap: 3, p: 4, border: 1, borderColor: 'divider', borderRadius: 2 }}
    >
      <Box
        sx={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 2,
        }}
      >
        <Typography id={headingId} component="h3" variant="h6">
          Leg {index + 1}
        </Typography>
        <Button
          size="small"
          aria-label={`Remove leg ${index + 1}`}
          disabled={!removable}
          onClick={onRemove}
        >
          Remove
        </Button>
      </Box>
      <Box sx={FIELDS}>
        {choice(
          'kind',
          'What it posts',
          [
            { value: 'AMOUNT', label: 'An amount from the event' },
            { value: 'ROUNDING', label: 'The currency rounding difference' },
          ],
          rounding
            ? 'Takes the fraction of a cent left after converting currencies, on whichever side needs it.'
            : undefined,
        )}
        {!rounding &&
          choice('side', 'Side', [
            { value: 'DEBIT', label: 'Debit' },
            { value: 'CREDIT', label: 'Credit' },
          ])}
        {!rounding &&
          choice(
            'target',
            'Posts to',
            [
              { value: 'ACCOUNT', label: 'One fixed account' },
              { value: 'ROLE', label: 'A role in the mapping set' },
            ],
            byRole ? 'The mapping set of the posting says which account it is.' : undefined,
          )}
        {byRole
          ? choice(
              'accountRole',
              'Account role',
              ROLES.map(({ value, label }) => ({ value, label })),
              role?.help,
            )
          : account}
        {!rounding &&
          text(
            'amountSource',
            'Amount code',
            'The amount as the product names it, e.g. PRINCIPAL. Not checked against a list.',
            true,
          )}
        {!rounding &&
          (leg.isResidual ? (
            <TextField
              label="Share (%)"
              value="What is left"
              disabled
              helperText="The other legs of this amount on this side take their shares first."
            />
          ) : (
            text('percentage', 'Share (%)', '100 for the whole amount.', true)
          ))}
        {text('narrative', 'Narrative', 'Optional. Shown on the journal line.')}
      </Box>
      {!rounding &&
        flag(
          'isResidual',
          'Takes what is left of the amount',
          'Needed on one leg when an amount is split over several legs on one side.',
        )}
      {!rounding &&
        flag(
          'settlesAtCarrying',
          'Settles a foreign balance at its value in the books',
          'For paying or collecting a foreign-currency balance. The realised gain or loss is then posted for you.',
        )}
    </Box>
  );
}
