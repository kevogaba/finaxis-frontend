'use client';

import { useState, type ReactNode, type Ref } from 'react';
import Autocomplete, { createFilterOptions } from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import TextField from '@mui/material/TextField';
import { getCountries, getCountryCallingCode, type CountryCode } from 'libphonenumber-js';
import { countryName } from '@/lib/countries';
import { isPhoneNumber, parsePhone, phoneCountry } from '@/lib/phone';

const nameWithCode = (country: CountryCode) =>
  `${countryName(country)} (+${getCountryCallingCode(country)})`;
const COUNTRIES = getCountries().sort((a, b) => countryName(a).localeCompare(countryName(b)));
/** By the country's name, its two letters or its calling code. */
const matching = createFilterOptions<CountryCode>({
  stringify: (country) => `${nameWithCode(country)} ${country}`,
});
/** Those that start with what is typed come first: Enter takes the first ("ug" is in Portugal too). */
const matchingFirst: typeof matching = (options, state) => {
  const typed = state.inputValue.trim().toLowerCase();
  const starts = (country: CountryCode) =>
    Number(country.toLowerCase() === typed || countryName(country).toLowerCase().startsWith(typed));
  return matching(options, state).sort((a, b) => starts(b) - starts(a));
};

interface Shown {
  country: CountryCode | null;
  text: string;
  /** The value this shows, so one its form sets is told from one it was given. */
  value: string;
}

/** A whole number without its country code, which the field beside it holds. */
function shownFor(value: string, fallback: string | undefined): Shown {
  const number = parsePhone(value);
  return number?.country
    ? {
        country: number.country,
        text: number
          .formatInternational()
          .slice(number.countryCallingCode.length + 1)
          .trim(),
        value,
      }
    : { country: phoneCountry(fallback) ?? null, text: value, value };
}

interface PhoneFieldProps {
  label: string;
  /** The country a number without a `+` is read in (ISO 3166-1), or `''` when it isn't known. */
  country?: string;
  /** E.164, or what is typed while that isn't a phone number yet: check it with `isPhoneNumber`. */
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  inputRef?: Ref<HTMLInputElement>;
  required?: boolean;
  error?: boolean;
  helperText?: ReactNode;
}

/**
 * The one way to enter a phone number (AGENTS.md): a country code and a number, held as E.164. A
 * local number is read in the country shown; a number typed with a `+` changes the country to its own.
 */
export function PhoneField({
  label,
  country,
  value,
  onChange,
  onBlur,
  inputRef,
  required = false,
  error = false,
  helperText,
}: PhoneFieldProps) {
  const [shown, setShown] = useState(() => shownFor(value, country));
  if (value !== shown.value) setShown(shownFor(value, country));

  const enter = (text: string, from: CountryCode | null) => {
    const number = parsePhone(text, from ?? undefined);
    // Several countries can share a code: the one chosen stands while its code is the number's.
    const chosen =
      number && (from === null || getCountryCallingCode(from) !== number.countryCallingCode)
        ? (number.country ?? from)
        : from;
    // An unfinished number keeps its country code, so it is never read as another country's.
    const unfinished =
      from !== null && text.trim() !== '' && !text.trim().startsWith('+')
        ? `+${getCountryCallingCode(from)} ${text.trim()}`
        : text.trim();
    const next = number?.number ?? unfinished;
    setShown({ country: chosen, text, value: next });
    if (next !== value) onChange(next);
  };

  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: '136px minmax(0, 1fr)', gap: 2 }}>
      <Autocomplete
        options={COUNTRIES}
        value={shown.country}
        onChange={(_event, next) => {
          enter(shown.text, next);
        }}
        filterOptions={matchingFirst}
        // The letters and the code only: a country's name can differ between the server and the browser.
        getOptionLabel={(option) => `${option} +${getCountryCallingCode(option)}`}
        renderOption={({ key, ...props }, option) => (
          <li key={key} {...props}>
            {nameWithCode(option)}
          </li>
        )}
        autoHighlight
        // No clear button, nor the room kept for one: the code would be cut short.
        sx={{
          '&.MuiAutocomplete-hasPopupIcon.MuiAutocomplete-hasClearIcon .MuiOutlinedInput-root': {
            pr: '39px',
          },
        }}
        slotProps={{
          clearIndicator: { sx: { display: 'none' } },
          popper: { placement: 'bottom-start', style: { width: 288 } },
        }}
        renderInput={(params) => <TextField {...params} label="Country code" />}
      />
      <TextField
        label={label}
        type="tel"
        required={required}
        value={shown.text}
        onChange={(event) => {
          enter(event.target.value, shown.country);
        }}
        onBlur={() => {
          // Only a whole number is written out: a wrong one stays as typed, to be corrected.
          if (isPhoneNumber(shown.value) && parsePhone(shown.value)?.country) {
            setShown(shownFor(shown.value, country));
          }
          onBlur?.();
        }}
        inputRef={inputRef}
        error={error}
        helperText={helperText}
        // Another person's number: the browser neither keeps it nor offers it again.
        autoComplete="off"
        slotProps={{ htmlInput: { maxLength: 40 } }}
      />
    </Box>
  );
}
