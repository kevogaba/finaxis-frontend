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
  DraftCheckbox,
  DraftFieldset,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { optionsOf } from '../../products/loan-product-rules';
import { REJECTIONS, SCOPES, STAGE_TYPES, type StageType } from '../policy-contract';
import {
  bandLabel,
  decides,
  FLAG_LABELS,
  flagsLabel,
  inOrder,
  peopleLabel,
  REJECTION_LABELS,
  SCOPE_LABELS,
  STAGE_TYPE_HELP,
  STAGE_TYPE_LABELS,
  votes,
} from '../policy-rules';
import {
  changesOf,
  newStage,
  stageFormSchema,
  STAGES_MAX,
  statedStage,
  type PolicyFormValues,
  type StageFormValues,
} from '../policy-schemas';
import { FlagsField } from './flags-field';

/** The stages in the order an application meets them, each written on a small form of its own. */
export function StagesField({
  control,
  currencyCode,
}: {
  control: Control<PolicyFormValues>;
  currencyCode: string;
}) {
  const { fields, append, update, remove } = useFieldArray({ control, name: 'stages' });
  const { errors } = useFormState({ control, name: 'stages' });
  /** The stage being written: one past the last for a new one. */
  const [open, setOpen] = useState<number | null>(null);
  const problem = errors.stages?.root?.message ?? errors.stages?.message;
  const close = () => {
    setOpen(null);
  };
  return (
    <DraftFieldset title="Stages">
      {problem && <Alert severity="error">{problem}</Alert>}
      {fields.length === 0 && (
        <Typography variant="body2" sx={{ color: 'text.secondary' }}>
          No stages yet. Every amount needs somebody who decides, and the board must decide on every
          loan to an insider.
        </Typography>
      )}
      {inOrder(fields.map(statedStage)).map(({ stage, index }) => {
        const name = `${stage.sequence}. ${STAGE_TYPE_LABELS[stage.type]}`;
        const spoken = `${name}, ${bandLabel(stage, currencyCode)}`;
        return (
          <Box
            key={fields[index]?.id ?? index}
            role="group"
            aria-label={spoken}
            sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 2 }}
          >
            <Box sx={{ flex: '1 1 260px', minWidth: 0 }}>
              <Typography sx={{ fontWeight: 650 }}>{name}</Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                {bandLabel(stage, currencyCode)}. {flagsLabel(stage.flags)}. {peopleLabel(stage)}.
              </Typography>
            </Box>
            <Button
              variant="text"
              aria-label={`Change ${spoken}`}
              onClick={() => {
                setOpen(index);
              }}
            >
              Change
            </Button>
            <Button
              variant="text"
              aria-label={`Remove ${spoken}`}
              onClick={() => {
                remove(index);
              }}
            >
              Remove
            </Button>
          </Box>
        );
      })}
      {fields.length < STAGES_MAX && (
        <Button
          variant="outlined"
          onClick={() => {
            setOpen(fields.length);
          }}
          sx={{ justifySelf: 'start' }}
        >
          Add stage
        </Button>
      )}
      <Dialog
        open={open !== null}
        onClose={close}
        fullWidth
        maxWidth="sm"
        aria-labelledby="stage-title"
      >
        {open !== null && (
          <StageForm
            stage={fields[open]}
            first={newStage(fields)}
            currencyCode={currencyCode}
            onSave={(stage) => {
              if (open === fields.length) append(stage, { shouldFocus: false });
              else update(open, stage);
              close();
            }}
            onClose={close}
          />
        )}
      </Dialog>
    </DraftFieldset>
  );
}

/** At most eight fields, whatever the kind: where the people are is asked of officers only, and what a
 * no does of those who vote. */
function StageForm({
  stage,
  first,
  currencyCode,
  onSave,
  onClose,
}: {
  stage: StageFormValues | undefined;
  first: StageFormValues;
  currencyCode: string;
  onSave: (stage: StageFormValues) => void;
  onClose: () => void;
}) {
  const schema = useMemo(() => stageFormSchema(currencyCode), [currencyCode]);
  const { control, handleSubmit, setValue } = useForm<StageFormValues>({
    resolver: zodResolver(schema),
    defaultValues: stage ?? first,
  });
  useUnsavedForm(control);
  const type = useWatch({ control, name: 'type' });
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
      <DialogTitle id="stage-title">{stage ? 'Change stage' : 'Add stage'}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 4 }}>
        <Box sx={{ pt: 2, display: 'grid', gap: 4 }}>
          <DraftSelect
            control={control}
            name="type"
            label="What happens"
            required
            options={optionsOf(STAGE_TYPES, STAGE_TYPE_LABELS)}
            help={type === '' ? 'Who looks at the application here.' : STAGE_TYPE_HELP[type]}
            onChosen={(chosen) => {
              const changes = changesOf(chosen as StageType);
              if (changes.scope) setValue('scope', changes.scope);
              if (changes.rejection) setValue('rejection', changes.rejection);
              if (changes.override === false) setValue('override', false);
            }}
          />
          <DraftTextField
            control={control}
            name="sequence"
            label="Place in the order"
            required
            maxLength={2}
            help="Stages with the same number share the amounts between them: a loan goes to one of them."
          />
          <DraftTextField
            control={control}
            name="above"
            label={`Loans above (${currencyCode})`}
            maxLength={24}
            help="Leave blank to start from the smallest loan."
          />
          <DraftTextField
            control={control}
            name="upTo"
            label={`Up to (${currencyCode})`}
            maxLength={24}
            help="Leave blank for no limit."
          />
          <FlagsField
            control={control}
            name="flags"
            legend="Only for these loans"
            labels={FLAG_LABELS}
            help="Tick none for all loans."
          />
          {type !== '' && !votes(type) && (
            <DraftSelect
              control={control}
              name="scope"
              label="Where they may be"
              required
              options={optionsOf(SCOPES, SCOPE_LABELS)}
            />
          )}
          <DraftTextField
            control={control}
            name="quorum"
            label="How many people"
            required
            maxLength={2}
            help="From 1 to 15 different people."
          />
          {type !== '' && votes(type) && (
            <DraftSelect
              control={control}
              name="rejection"
              label="If somebody says no"
              required
              options={optionsOf(REJECTIONS, REJECTION_LABELS)}
            />
          )}
          {type !== '' && decides(type) && (
            <DraftCheckbox
              control={control}
              name="override"
              label="May go past a failed check, with a written reason. Never past a limit in the law."
            />
          )}
        </Box>
      </DialogContent>
      <DialogActions>
        <Button variant="text" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="contained">
          {stage ? 'Keep change' : 'Add stage'}
        </Button>
      </DialogActions>
    </Box>
  );
}
