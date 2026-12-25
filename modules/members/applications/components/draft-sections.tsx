import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { sectionAction, type DraftSection } from '../application-rules';
import type { DraftCheck } from '../draft-access';

const STATES: Record<DraftSection['state'], string> = {
  added: 'Added',
  'to-finish': 'To finish',
  'not-started': 'Not started',
  unknown: "Couldn't be checked",
};

/** What the reader should know before trusting the list, or `null` when it is whole. */
function caveat(checked: DraftCheck): string | null {
  if (checked === null) return null;
  if (checked === 'failed') {
    return "What this application still needs couldn't be checked. Reload the page to try again.";
  }
  return checked.unknown === null
    ? null
    : `More may be needed than is listed here: ${checked.unknown}. The application can't be submitted until your administrator puts that right.`;
}

/** What an application is made of, how far each part is and what it still needs. Its author goes
 * into a part from here. */
export function DraftSections({
  sections,
  editable,
  checked = null,
}: {
  sections: readonly DraftSection[];
  editable: boolean;
  checked?: DraftCheck;
}) {
  const warning = caveat(checked);
  const complete = checked !== null && checked !== 'failed' && checked.complete;
  return (
    <SectionCard
      title="What is needed"
      description={complete ? 'Everything needed is recorded.' : undefined}
    >
      {warning && (
        <Alert severity="warning" role="note" sx={{ mx: 4, mt: 3 }}>
          {warning}
        </Alert>
      )}
      <Box component="ul" role="list" sx={{ m: 0, p: 0, listStyle: 'none' }}>
        {sections.map(({ id, label, state, optional, needs, note, href }) => (
          <Box
            key={id}
            component="li"
            sx={{
              px: 4,
              py: 2,
              minHeight: 60,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 3,
              '& + &': { borderTop: 1, borderColor: 'divider' },
            }}
          >
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 700 }}>{label}</Typography>
              <Typography
                variant="body2"
                sx={{ color: state === 'added' ? 'success.main' : 'text.secondary' }}
              >
                {optional && state === 'not-started' ? 'Not started, optional' : STATES[state]}
              </Typography>
              {[needs, note].map(
                (text) =>
                  text && (
                    <Typography key={text} variant="body2">
                      {text}
                    </Typography>
                  ),
              )}
            </Box>
            {editable && href !== null && (
              <Button
                component={NextLink}
                href={href}
                variant="outlined"
                aria-label={sectionAction({ id, label, state }).full}
                sx={{ flexShrink: 0, minHeight: 44 }}
              >
                {sectionAction({ id, label, state }).verb}
              </Button>
            )}
          </Box>
        ))}
      </Box>
    </SectionCard>
  );
}
