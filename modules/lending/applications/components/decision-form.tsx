'use client';

import { useMemo } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Checkbox from '@mui/material/Checkbox';
import FormControl from '@mui/material/FormControl';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import FormLabel from '@mui/material/FormLabel';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Typography from '@mui/material/Typography';
import { useController, useForm, useWatch, type Control } from 'react-hook-form';
import { useUnsavedForm } from '@/components/navigation/unsaved-changes';
import {
  DraftForm,
  DraftSelect,
  DraftTextField,
} from '@/modules/members/applications/components/draft-form-parts';
import { useDraftForm } from '@/modules/members/applications/components/use-draft-form';
import { decideOnApplication } from '../application-actions';
import { REFUSAL_CODES, type Check, type ReviewStage } from '../application-contract';
import { applicationPath, CHECK_NAMES, decidePath, REFUSAL_LABELS } from '../application-rules';
import { REFUSAL_MESSAGES, STAGE_WORDS } from '../decision-rules';
import {
  decisionFormSchema,
  NEW_DECISION,
  NOTE_MAX,
  type DecisionFormValues,
} from '../decision-schemas';

type FormControlOf = Control<DecisionFormValues>;

const LABELS = {
  outcome: 'Your decision',
  refusalCode: 'Reason the member is told',
  setAside: 'Checks to set aside',
  note: 'Note for the staff',
  noInterest: 'No interest in this loan',
} as const;

interface Choice {
  value: DecisionFormValues['outcome'];
  label: string;
  help: string;
}

function OutcomeField({
  control,
  choices,
}: {
  control: FormControlOf;
  choices: readonly Choice[];
}) {
  const { field, fieldState } = useController({ control, name: 'outcome' });
  const error = fieldState.error?.message;
  return (
    <FormControl error={Boolean(error)} required>
      <FormLabel id="decision-outcome">{LABELS.outcome}</FormLabel>
      <RadioGroup
        aria-labelledby="decision-outcome"
        aria-describedby={error ? 'decision-outcome-error' : undefined}
        name={field.name}
        value={field.value}
        onChange={field.onChange}
        onBlur={field.onBlur}
        sx={{ gap: 2, mt: 2 }}
      >
        {choices.map(({ value, label, help }, index) => (
          <FormControlLabel
            key={value}
            value={value}
            control={
              <Radio
                slotProps={{
                  input: {
                    ref: index === 0 ? field.ref : undefined,
                    'aria-describedby': `decision-${value}`,
                  },
                }}
              />
            }
            label={
              <>
                {label}
                <Typography
                  id={`decision-${value}`}
                  component="span"
                  variant="body2"
                  aria-hidden
                  sx={{ display: 'block', color: 'text.secondary' }}
                >
                  {help}
                </Typography>
              </>
            }
          />
        ))}
      </RadioGroup>
      {error && <FormHelperText id="decision-outcome-error">{error}</FormHelperText>}
    </FormControl>
  );
}

/** Each check that isn't passed, to approve the loan in spite of. */
function SetAsideField({ control, checks }: { control: FormControlOf; checks: readonly Check[] }) {
  const { field } = useController({ control, name: 'setAside' });
  return (
    <FormControl component="fieldset">
      <FormLabel component="legend">{LABELS.setAside}</FormLabel>
      {checks.map((check, index) => (
        <FormControlLabel
          key={check}
          label={`Approve although this isn’t passed: ${CHECK_NAMES[check]}`}
          control={
            <Checkbox
              checked={field.value.includes(check)}
              onChange={(_event, checked) => {
                field.onChange(
                  checked ? [...field.value, check] : field.value.filter((each) => each !== check),
                );
              }}
              onBlur={field.onBlur}
              slotProps={{ input: { ref: index === 0 ? field.ref : undefined } }}
            />
          }
        />
      ))}
      <FormHelperText>
        Leave these unticked where a later step decides about them. Your name and your note are kept
        with each.
      </FormHelperText>
    </FormControl>
  );
}

function NoInterestField({ control }: { control: FormControlOf }) {
  const { field, fieldState } = useController({ control, name: 'noInterest' });
  const error = fieldState.error?.message;
  return (
    <FormControl error={Boolean(error)}>
      <FormControlLabel
        label="I have no interest in this loan. I am not the applicant, a relative of theirs, or somebody who signs for them."
        control={
          <Checkbox
            name={field.name}
            checked={field.value}
            onChange={field.onChange}
            onBlur={field.onBlur}
            slotProps={{
              input: {
                ref: field.ref,
                'aria-invalid': Boolean(error),
                'aria-describedby': error ? 'decision-interest-error' : undefined,
              },
            }}
          />
        }
      />
      {error && <FormHelperText id="decision-interest-error">{error}</FormHelperText>}
    </FormControl>
  );
}

const SUBMIT = { yes: 'Save my decision', return: 'Send it back' } as const;

/** What one person says at the open step. The amount is the one they looked at above. */
export function DecisionForm({
  applicationId,
  rowVersion,
  stage,
  less,
  amountText,
  yes,
  failed,
  contextOrganisationId,
}: {
  applicationId: string;
  rowVersion: number;
  stage: ReviewStage;
  /** The amount they looked at, where it is less than what was on the table. */
  less: string | null;
  amountText: string;
  /** Whether a yes is possible here at all. */
  yes: boolean;
  /** The checks that a step may set aside. */
  failed: readonly Check[];
  contextOrganisationId: string;
}) {
  const schema = useMemo(() => decisionFormSchema(less !== null), [less]);
  const form = useForm<DecisionFormValues>({
    resolver: zodResolver(schema),
    defaultValues: NEW_DECISION,
  });
  const { control } = form;
  useUnsavedForm(control);
  const [outcome, refusalCode] = useWatch({ control, name: ['outcome', 'refusalCode'] });
  const words = STAGE_WORDS[stage];
  const approves = words.outcome === 'APPROVE';
  const setsAside = approves && outcome === 'yes' && failed.length > 0;
  const refuses = outcome === 'refuse';
  const state = useDraftForm(form, {
    action: decideOnApplication,
    labels: {
      outcome: LABELS.outcome,
      ...(refuses && { refusalCode: LABELS.refusalCode }),
      ...(setsAside && { setAside: LABELS.setAside }),
      note: LABELS.note,
      noInterest: LABELS.noInterest,
    },
    sent: {
      applicationId,
      rowVersion: String(rowVersion),
      stage,
      lessThanAsked: less ?? '',
    },
    contextOrganisationId,
  });
  const choices: Choice[] = [
    ...(yes
      ? [{ value: 'yes' as const, label: `${words.yes}, for ${amountText}`, help: words.help }]
      : []),
    {
      value: 'return',
      label: 'Send it back to be corrected',
      help: 'Whoever wrote it down can change it and send it again. Every step then starts anew.',
    },
    {
      value: 'refuse',
      label: stage === 'COMMITTEE' || stage === 'BOARD' ? 'No, refuse it' : 'Refuse it',
      help: 'The member gets a message with the reason you choose.',
    },
  ];
  return (
    <DraftForm
      state={state}
      submitLabel={refuses ? 'Refuse this loan' : SUBMIT[outcome === 'return' ? 'return' : 'yes']}
      cancelHref={applicationPath(applicationId)}
      reloadHref={decidePath(applicationId)}
    >
      <OutcomeField control={control} choices={choices} />
      {refuses && (
        <Box sx={{ display: 'grid', gap: 3 }}>
          <DraftSelect
            control={control}
            name="refusalCode"
            label={LABELS.refusalCode}
            required
            emptyLabel="Choose a reason"
            options={REFUSAL_CODES.map((value) => ({ value, label: REFUSAL_LABELS[value] }))}
            help="From a list, because it is sent to the member."
          />
          {refusalCode !== '' && (
            <Alert severity="info">
              {`The member reads: “${REFUSAL_MESSAGES[refusalCode]}”. Nothing else you write here is sent.`}
            </Alert>
          )}
        </Box>
      )}
      {setsAside && <SetAsideField control={control} checks={failed} />}
      <DraftTextField
        control={control}
        name="note"
        label={LABELS.note}
        multiline
        maxLength={NOTE_MAX}
        required={outcome === 'return' || refuses || (outcome === 'yes' && less !== null)}
        help={
          outcome === 'return'
            ? 'What has to be corrected. The person who wrote it down reads this.'
            : 'The staff who open this application see it. The member never does.'
        }
      />
      <NoInterestField control={control} />
    </DraftForm>
  );
}
