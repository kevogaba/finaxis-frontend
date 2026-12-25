'use client';

import { useState } from 'react';
import Button from '@mui/material/Button';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import TextField from '@mui/material/TextField';
import { ReasonDialog } from '@/components/data-display/reason-dialog';
import { useToast } from '@/components/providers/toast-provider';
import { identifierInSentence } from '../../applications/readiness-rules';
import { identifierTypeLabel } from '../../record/member-record-rules';
import { recordIdentityCheck } from '../verification-actions';
import { documentLabel, proofOf } from '../verification-rules';

interface IdentityCheckProps {
  memberId: string;
  rowVersion: number;
  identifier: { id: string; type: string };
  contextOrganisationId?: string;
}

/** Checks one number against its document: the officer types it, and the platform compares. */
export function IdentityCheck({
  memberId,
  rowVersion,
  identifier: { id, type },
  contextOrganisationId,
}: IdentityCheckProps) {
  const notify = useToast();
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState('VERIFIED');
  const label = identifierTypeLabel(type);
  return (
    <>
      <Button
        size="small"
        variant="outlined"
        aria-label={`Check ${label}`}
        onClick={() => {
          setOutcome('VERIFIED');
          setOpen(true);
        }}
      >
        Check
      </Button>
      <ReasonDialog
        open={open}
        title={`Check the ${identifierInSentence(type)}`}
        description={`Look at the ${documentLabel(proofOf(type) ?? '')} and type its number. The number recorded isn't shown to you, so that it is really compared.`}
        confirmLabel="Record check"
        reason="none"
        action={recordIdentityCheck}
        contextOrganisationId={contextOrganisationId}
        onClose={() => {
          setOpen(false);
        }}
        onSuccess={() => {
          setOpen(false);
          notify('Check recorded');
        }}
        fields={(errors) => (
          <>
            <input type="hidden" name="memberId" value={memberId} />
            <input type="hidden" name="identifierId" value={id} />
            <input type="hidden" name="identifierType" value={type} />
            <input type="hidden" name="rowVersion" value={rowVersion} />
            <FormControl>
              <FormLabel id="identity-check-outcome">What does the document show?</FormLabel>
              <RadioGroup
                aria-labelledby="identity-check-outcome"
                name="outcome"
                value={outcome}
                onChange={(_event, value) => {
                  setOutcome(value);
                }}
              >
                <FormControlLabel
                  value="VERIFIED"
                  control={<Radio />}
                  label="It is this person's, and I can read the number"
                />
                <FormControlLabel
                  value="NOT_VERIFIED"
                  control={<Radio />}
                  label="It doesn’t match this person or the application"
                />
              </RadioGroup>
            </FormControl>
            {outcome === 'VERIFIED' && (
              <TextField
                name="documentNumber"
                label="Number on the document"
                required
                error={Boolean(errors.documentNumber)}
                helperText={errors.documentNumber}
                slotProps={{ htmlInput: { maxLength: 254, autoComplete: 'off' } }}
              />
            )}
          </>
        )}
      />
    </>
  );
}
