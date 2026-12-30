'use client';

import { useFieldArray, useFormState, type Control } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import {
  DraftFieldset,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { TIERS_MAX, type RulesFormValues } from '../deposit-product-schemas';

/** The rate a year for each step of the balance. The first starts at zero, so only the others ask
 * where they start. */
export function RateSteps({
  control,
  currencyCode,
  startsFrom,
}: {
  control: Control<RulesFormValues>;
  currencyCode: string;
  /** What a step is measured in: the balance, or the amount deposited. */
  startsFrom: string;
}) {
  const { fields, append, remove } = useFieldArray({ control, name: 'tiers' });
  const { errors } = useFormState({ control });
  const whole = errors.tiers?.root?.message ?? errors.tiers?.message;
  return (
    <DraftFieldset title="Rates">
      {whole && <Alert severity="error">{whole}</Alert>}
      {fields.map((field, index) => {
        const number = index + 1;
        return (
          <Box
            key={field.id}
            role="group"
            aria-label={`Step ${number}`}
            sx={{
              display: 'grid',
              gap: 3,
              alignItems: 'start',
              gridTemplateColumns: {
                xs: 'minmax(0, 1fr)',
                sm: 'minmax(0, 1fr) minmax(0, 1fr) 88px',
              },
            }}
          >
            {index === 0 ? (
              <Typography sx={{ alignSelf: { sm: 'center' }, fontWeight: 650 }}>
                {fields.length === 1 ? `Any ${startsFrom}` : `From ${currencyCode} 0`}
              </Typography>
            ) : (
              <DraftTextField
                control={control}
                name={`tiers.${index}.from`}
                label={`Step ${number} starts at (${currencyCode})`}
                required
                maxLength={24}
              />
            )}
            <DraftTextField
              control={control}
              name={`tiers.${index}.rate`}
              label={fields.length === 1 ? 'Rate a year (%)' : `Step ${number} rate a year (%)`}
              required
              maxLength={10}
            />
            {index > 0 && (
              <Button
                variant="text"
                aria-label={`Remove step ${number}`}
                onClick={() => {
                  remove(index);
                }}
                sx={{ minHeight: 40, justifySelf: 'start' }}
              >
                Remove
              </Button>
            )}
          </Box>
        );
      })}
      {fields.length < TIERS_MAX && (
        <Button
          variant="outlined"
          onClick={() => {
            append({ from: '', rate: '' });
          }}
          sx={{ justifySelf: 'start' }}
        >
          Add a higher rate for a larger {startsFrom}
        </Button>
      )}
    </DraftFieldset>
  );
}
