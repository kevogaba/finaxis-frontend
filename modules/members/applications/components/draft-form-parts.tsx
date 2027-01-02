'use client';

import type { ReactNode } from 'react';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useController, type Control, type FieldValues, type Path } from 'react-hook-form';
import NextLink from '@/components/navigation/next-link';
import { PhoneField } from '@/components/data-display/phone-field';
import type { SelectOption } from '@/lib/countries';
import type { DraftFormState } from './use-draft-form';

/** What a field says when its value on record is hidden, and stays while it is left blank. */
export const staysOnRecord = (mask: string | undefined) =>
  mask === undefined ? undefined : `On record: ${mask}. Leave it blank to keep it.`;

/** What a field says when its value on record is hidden, and has to be typed again to stay. */
export const onRecord = (mask: string | null | undefined) =>
  mask ? `On record: ${mask}. Type it again to keep it.` : undefined;

interface FieldProps<V extends FieldValues> {
  control: Control<V>;
  name: Path<V>;
  label: string;
  required?: boolean;
  /** Under the field while it has no error; "Optional." when it isn't required. */
  help?: string;
}

function useDraftField<V extends FieldValues>({
  control,
  name,
  required = false,
  help,
}: FieldProps<V>) {
  const { field, fieldState } = useController({ control, name });
  return {
    field,
    error: Boolean(fieldState.error),
    helperText: fieldState.error?.message ?? help ?? (required ? undefined : 'Optional.'),
  };
}

export function DraftTextField<V extends FieldValues>({
  maxLength,
  type = 'text',
  disabled = false,
  multiline = false,
  ...props
}: FieldProps<V> & {
  maxLength?: number;
  type?: 'text' | 'date';
  disabled?: boolean;
  /** For a sentence or two, such as a note. */
  multiline?: boolean;
}) {
  const { field, error, helperText } = useDraftField(props);
  return (
    <TextField
      label={props.label}
      required={props.required}
      type={type}
      disabled={disabled}
      multiline={multiline}
      minRows={multiline ? 3 : undefined}
      maxRows={multiline ? 12 : undefined}
      name={field.name}
      value={field.value}
      onChange={field.onChange}
      onBlur={field.onBlur}
      inputRef={field.ref}
      error={error}
      helperText={helperText}
      // Another person's details: the browser neither keeps them nor offers them again.
      autoComplete="off"
      slotProps={{
        htmlInput: { maxLength },
        ...(type === 'date' ? { inputLabel: { shrink: true } } : {}),
      }}
    />
  );
}

/** Yes or no. */
export function DraftCheckbox<V extends FieldValues>({
  control,
  name,
  label,
}: Pick<FieldProps<V>, 'control' | 'name' | 'label'>) {
  const { field } = useController({ control, name });
  return (
    <FormControlLabel
      label={label}
      control={
        <Checkbox
          name={field.name}
          checked={field.value === true}
          onChange={field.onChange}
          onBlur={field.onBlur}
          slotProps={{ input: { ref: field.ref } }}
        />
      }
    />
  );
}

/** A phone number, held as E.164. `country` is the one a local number is read in. */
export function DraftPhoneField<V extends FieldValues>({
  country,
  ...props
}: FieldProps<V> & { country: string }) {
  const { field, error, helperText } = useDraftField(props);
  return (
    <PhoneField
      label={props.label}
      required={props.required}
      country={country}
      value={field.value}
      onChange={field.onChange}
      onBlur={field.onBlur}
      inputRef={field.ref}
      error={error}
      helperText={helperText}
    />
  );
}

/** One of a few. */
export function DraftSelect<V extends FieldValues>({
  options,
  emptyLabel = 'Not recorded',
  onChosen,
  ...props
}: FieldProps<V> & {
  options: readonly SelectOption[];
  emptyLabel?: string;
  /** What else changes with the choice, before the step is checked. */
  onChosen?: (value: string) => void;
}) {
  const { field, error, helperText } = useDraftField(props);
  return (
    <TextField
      select
      label={props.label}
      required={props.required}
      name={field.name}
      value={field.value}
      onChange={(event) => {
        field.onChange(event);
        onChosen?.(event.target.value);
      }}
      onBlur={field.onBlur}
      inputRef={field.ref}
      error={error}
      helperText={helperText}
      slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
    >
      {!props.required && <MenuItem value="">{emptyLabel}</MenuItem>}
      {options.map(({ value, label }) => (
        <MenuItem key={value} value={value}>
          {label}
        </MenuItem>
      ))}
    </TextField>
  );
}

/** One of many, found by typing. */
export function DraftPicker<V extends FieldValues>({
  options,
  ...props
}: FieldProps<V> & { options: readonly SelectOption[] }) {
  const { field, error, helperText } = useDraftField(props);
  return (
    <Autocomplete
      options={options}
      value={options.find((option) => option.value === field.value) ?? null}
      onChange={(_event, option) => {
        field.onChange(option?.value ?? '');
      }}
      isOptionEqualToValue={(option, selected) => option.value === selected.value}
      renderInput={(params) => (
        <TextField
          {...params}
          label={props.label}
          required={props.required}
          inputRef={field.ref}
          onBlur={field.onBlur}
          error={error}
          helperText={helperText}
        />
      )}
    />
  );
}

export function DraftFieldset({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Box component="fieldset" sx={{ m: 0, p: 0, border: 0, minWidth: 0, display: 'grid', gap: 4 }}>
      <Typography component="legend" variant="subtitle1" sx={{ p: 0, mb: 4 }}>
        {title}
      </Typography>
      {children}
    </Box>
  );
}

const RELOADS: ReadonlySet<string> = new Set([
  'member.stale',
  'member.change_pending',
  'member.change_stale',
  'member.employer_stale',
  'member.employer_change_pending',
  'payments.settlement_account_stale',
  'payments.till_stale',
  'lending.application_stale',
  'idempotency_key_reused',
]);

/** What every form says it does for a member already admitted. */
export const PROPOSE = 'Propose change';

interface DraftFormProps {
  state: DraftFormState;
  submitLabel: string;
  cancelHref: string;
  /** This form's own page, offered again when what is stored is no longer what it opened on. */
  reloadHref?: string;
  /** What that link says, for a form whose own page may be gone. */
  reloadLabel?: string;
  children: ReactNode;
}

/** What went wrong with a save, with a way to the page's current state where that is what helps. */
export function DraftFailure({
  state: { alertRef, blocked, failure, pending, proposes },
  reloadHref,
  reloadLabel = 'Reload without saving',
}: Pick<DraftFormProps, 'state' | 'reloadHref' | 'reloadLabel'>) {
  if (pending) return null;
  if (blocked) {
    return (
      <Alert ref={alertRef} severity="error" tabIndex={-1}>
        {proposes
          ? 'Nothing was proposed. Something else on this record has to be corrected first: check its other sections.'
          : 'Nothing was saved. Something recorded elsewhere on this application has to be corrected first: check its other sections.'}
      </Alert>
    );
  }
  if (!failure) return null;
  return (
    <Alert ref={alertRef} severity="error" tabIndex={-1}>
      {failure.formError}
      {RELOADS.has(failure.code ?? '') && reloadHref && (
        <>
          {' '}
          <NextLink href={reloadHref} dropsChanges>
            {reloadLabel}
          </NextLink>
        </>
      )}
      {failure.requestId && ` Reference: ${failure.requestId}`}
    </Alert>
  );
}

/** The form's frame: what went wrong on top, one column of fields, and Cancel beside the button. At
 * most eight fields: more are a `DraftWizard`. */
export function DraftForm({
  state,
  submitLabel,
  cancelHref,
  reloadHref,
  reloadLabel,
  children,
}: DraftFormProps) {
  const { highlighted, pending, save, submitRef } = state;
  return (
    <Box
      component="form"
      // Before the page is ready the browser submits a form itself: never the person's details in
      // the address, as GET would put them.
      method="post"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
      sx={{ p: 4.5, maxWidth: 640, display: 'grid', gap: 4 }}
    >
      <DraftFailure state={state} reloadHref={reloadHref} reloadLabel={reloadLabel} />
      {highlighted.length > 0 && (
        <Alert severity="error">Check the highlighted fields: {highlighted.join(', ')}.</Alert>
      )}
      {children}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 2 }}>
        <Button component={NextLink} href={cancelHref} variant="outlined" disabled={pending}>
          Cancel
        </Button>
        <Button ref={submitRef} type="submit" variant="contained" loading={pending}>
          {state.proposes ? PROPOSE : submitLabel}
        </Button>
      </Box>
    </Box>
  );
}
