import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { sectionAction, type DraftSection } from '../application-rules';

const STATES: Record<DraftSection['state'], string> = {
  added: 'Added',
  'to-finish': 'To finish',
  'not-started': 'Not started',
  unknown: "Couldn't be checked",
};

/** What an application is made of and how far each part is. Its author goes into a part from here. */
export function DraftSections({
  sections,
  editable,
}: {
  sections: readonly DraftSection[];
  editable: boolean;
}) {
  return (
    <SectionCard title="What is needed">
      <Box component="ul" role="list" sx={{ m: 0, p: 0, listStyle: 'none' }}>
        {sections.map(({ id, label, state, optional, href }) => (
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
            </Box>
            {editable && (
              <Button
                component={NextLink}
                href={href}
                variant="outlined"
                aria-label={sectionAction({ label, state }).full}
                sx={{ flexShrink: 0, minHeight: 44 }}
              >
                {sectionAction({ label, state }).verb}
              </Button>
            )}
          </Box>
        ))}
      </Box>
    </SectionCard>
  );
}
