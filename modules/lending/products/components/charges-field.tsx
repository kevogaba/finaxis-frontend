'use client';

import { useMemo, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useFieldArray, useForm, useFormState, useWatch, type Control } from 'react-hook-form';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Typography from '@mui/material/Typography';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftFieldset,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { BASES, CHARGE_ROLES, TIMINGS } from '../loan-product-contract';
import {
  BASIS_LABELS,
  chargeValue,
  optionsOf,
  ROLE_LABELS,
  TIMING_LABELS,
} from '../loan-product-rules';
import {
  chargeFormSchema,
  CHARGES_MAX,
  CODE_MAX,
  NAME_MAX,
  NEW_CHARGE,
  statedCharge,
  type ChargeFormValues,
  type RulesFormValues,
} from '../loan-product-schemas';

/** The product's charges, each written on a small form of its own. */
export function ChargesField({
  control,
  currencyCode,
}: {
  control: Control<RulesFormValues>;
  currencyCode: string;
}) {
  const { fields, append, update, remove } = useFieldArray({ control, name: 'charges' });
  const { errors } = useFormState({ control, name: 'charges' });
  /** The row being written: one past the last for a new charge. */
  const [open, setOpen] = useState<number | null>(null);
  const problem = errors.charges?.root?.message ?? errors.charges?.message;
  return (
    <DraftFieldset title="Charges">
      {problem && <Alert severity="error">{problem}</Alert>}
      {fields.length === 0 && (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          No charges. Add one for a processing fee or an insurance premium.
        </Typography>
      )}
      {fields.map((charge, index) => (
        <Box
          key={charge.id}
          role="group"
          aria-label={charge.name}
          sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}
        >
          <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
            <Typography sx={{ fontWeight: 650 }}>{charge.name}</Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {chargeValue(statedCharge(charge), currencyCode)}
            </Typography>
          </Box>
          <Button
            variant="text"
            aria-label={`Change ${charge.name}`}
            onClick={() => {
              setOpen(index);
            }}
          >
            Change
          </Button>
          <Button
            variant="text"
            aria-label={`Remove ${charge.name}`}
            onClick={() => {
              remove(index);
            }}
          >
            Remove
          </Button>
        </Box>
      ))}
      {fields.length < CHARGES_MAX && (
        <Button
          variant="outlined"
          onClick={() => {
            setOpen(fields.length);
          }}
          sx={{ justifySelf: 'start' }}
        >
          Add charge
        </Button>
      )}
      <Dialog
        open={open !== null}
        onClose={() => {
          setOpen(null);
        }}
        fullWidth
        maxWidth="sm"
        aria-labelledby="charge-title"
      >
        {open !== null && (
          <ChargeForm
            charge={fields[open]}
            currencyCode={currencyCode}
            taken={fields.filter((_charge, index) => index !== open).map(({ code }) => code)}
            onSave={(charge) => {
              if (open === fields.length) append(charge, { shouldFocus: false });
              else update(open, charge);
              setOpen(null);
            }}
            onClose={() => {
              setOpen(null);
            }}
          />
        )}
      </Dialog>
    </DraftFieldset>
  );
}

function ChargeForm({
  charge,
  currencyCode,
  taken,
  onSave,
  onClose,
}: {
  charge: ChargeFormValues | undefined;
  currencyCode: string;
  taken: readonly string[];
  onSave: (charge: ChargeFormValues) => void;
  onClose: () => void;
}) {
  const schema = useMemo(() => chargeFormSchema(currencyCode, taken), [currencyCode, taken]);
  const { control, handleSubmit } = useForm<ChargeFormValues>({
    resolver: zodResolver(schema),
    defaultValues: charge ?? NEW_CHARGE,
  });
  useUnsavedForm(control);
  const basis = useWatch({ control, name: 'basis' });
  const isPercent = basis === 'PERCENT';
  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event) => {
        // The dialog is inside the rules form for React, which would take this submit as its own.
        event.stopPropagation();
        void handleSubmit(onSave)(event);
      }}
    >
      <DialogTitle id="charge-title">{charge ? 'Change charge' : 'Add charge'}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 4 }}>
        <Box sx={{ pt: 2, display: 'grid', gap: 4 }}>
          <DraftTextField
            control={control}
            name="name"
            label="Name"
            required
            maxLength={NAME_MAX}
            help="As the member reads it on the offer."
          />
          <DraftTextField
            control={control}
            name="code"
            label="Code"
            required
            maxLength={CODE_MAX}
            help="Capital letters, digits and _, such as PROCESSING."
          />
          <DraftSelect
            control={control}
            name="basis"
            label="Stated as"
            required
            options={optionsOf(BASES, BASIS_LABELS)}
          />
          <DraftTextField
            control={control}
            name="value"
            label={isPercent ? 'Percentage of the loan (%)' : `Amount (${currencyCode})`}
            required
            maxLength={24}
          />
          {isPercent && (
            <>
              <DraftTextField
                control={control}
                name="minimum"
                label={`At least (${currencyCode})`}
                maxLength={24}
              />
              <DraftTextField
                control={control}
                name="maximum"
                label={`At most (${currencyCode})`}
                maxLength={24}
              />
            </>
          )}
          <DraftSelect
            control={control}
            name="timing"
            label="Paid"
            required
            options={optionsOf(TIMINGS, TIMING_LABELS)}
          />
          <DraftSelect
            control={control}
            name="role"
            label="The money is"
            required
            options={optionsOf(CHARGE_ROLES, ROLE_LABELS)}
          />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button variant="text" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="contained">
          {charge ? 'Keep change' : 'Add charge'}
        </Button>
      </DialogActions>
    </Box>
  );
}
