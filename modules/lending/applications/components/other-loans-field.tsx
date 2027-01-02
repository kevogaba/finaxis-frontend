'use client';

import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useFieldArray, useForm, useWatch, type Control } from 'react-hook-form';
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
import { formatMoney } from '../../products/loan-product-rules';
import {
  LENDER_MAX,
  NEW_OTHER_LOAN,
  OTHER_LOANS_MAX,
  otherLoanSchema,
  type ApplicationFormValues,
  type OtherLoanValues,
} from '../application-schemas';
import { OTHER_LOANS_LABELS } from './application-fields';

/** What the applicant owes elsewhere, each loan written on a small form of its own. */
export function OtherLoansField({
  control,
  currencyCode,
}: {
  control: Control<ApplicationFormValues>;
  currencyCode: string;
}) {
  const { fields, append, update, remove } = useFieldArray({ control, name: 'otherLoans' });
  const owes = useWatch({ control, name: 'owesOthers' });
  /** The row being written: one past the last for a new loan. */
  const [open, setOpen] = useState<number | null>(null);
  const close = () => {
    setOpen(null);
  };
  return (
    <>
      <DraftSelect
        control={control}
        name="owesOthers"
        label={OTHER_LOANS_LABELS.owesOthers}
        emptyLabel="Not asked yet"
        options={[
          { value: 'yes', label: 'Yes' },
          { value: 'no', label: 'No' },
        ]}
        help="Banks, other SACCOs, mobile loans. Their loans here are counted without writing them down."
      />
      {owes === 'yes' && (
        <DraftFieldset title={OTHER_LOANS_LABELS.otherLoans}>
          {fields.map((loan, index) => (
            <Box
              key={loan.id}
              role="group"
              aria-label={loan.lender}
              sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}
            >
              <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
                <Typography sx={{ fontWeight: 650, overflowWrap: 'anywhere' }}>
                  {loan.lender}
                </Typography>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  {`${formatMoney(loan.outstanding, currencyCode)} still owed, ${formatMoney(loan.monthlyInstalment, currencyCode)} each month`}
                </Typography>
              </Box>
              <Button
                variant="text"
                aria-label={`Change ${loan.lender}`}
                onClick={() => {
                  setOpen(index);
                }}
              >
                Change
              </Button>
              <Button
                variant="text"
                aria-label={`Remove ${loan.lender}`}
                onClick={() => {
                  remove(index);
                }}
              >
                Remove
              </Button>
            </Box>
          ))}
          {fields.length < OTHER_LOANS_MAX && (
            <Button
              variant="outlined"
              onClick={() => {
                setOpen(fields.length);
              }}
              sx={{ justifySelf: 'start' }}
            >
              Add loan
            </Button>
          )}
        </DraftFieldset>
      )}
      <Dialog
        open={open !== null}
        onClose={close}
        fullWidth
        maxWidth="sm"
        aria-labelledby="other-loan-title"
      >
        {open !== null && (
          <OtherLoanForm
            loan={fields[open]}
            currencyCode={currencyCode}
            onSave={(loan) => {
              if (open === fields.length) append(loan, { shouldFocus: false });
              else update(open, loan);
              close();
            }}
            onClose={close}
          />
        )}
      </Dialog>
    </>
  );
}

function OtherLoanForm({
  loan,
  currencyCode,
  onSave,
  onClose,
}: {
  loan: OtherLoanValues | undefined;
  currencyCode: string;
  onSave: (loan: OtherLoanValues) => void;
  onClose: () => void;
}) {
  const { control, handleSubmit } = useForm<OtherLoanValues>({
    resolver: zodResolver(otherLoanSchema),
    defaultValues: loan ?? NEW_OTHER_LOAN,
  });
  useUnsavedForm(control);
  return (
    <Box
      component="form"
      noValidate
      onSubmit={(event) => {
        // The dialog is inside the application's form for React, which would take this submit as its own.
        event.stopPropagation();
        void handleSubmit(onSave)(event);
      }}
    >
      <DialogTitle id="other-loan-title">{loan ? 'Change loan' : 'Add loan'}</DialogTitle>
      <DialogContent>
        <Box sx={{ pt: 2, display: 'grid', gap: 4 }}>
          <DraftTextField
            control={control}
            name="lender"
            label="Who lent it"
            required
            maxLength={LENDER_MAX}
          />
          <DraftTextField
            control={control}
            name="outstanding"
            label={`Still owed (${currencyCode})`}
            required
            maxLength={24}
          />
          <DraftTextField
            control={control}
            name="monthlyInstalment"
            label={`Paid each month (${currencyCode})`}
            required
            maxLength={24}
          />
        </Box>
      </DialogContent>
      <DialogActions>
        <Button variant="text" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="contained">
          {loan ? 'Keep change' : 'Add loan'}
        </Button>
      </DialogActions>
    </Box>
  );
}
