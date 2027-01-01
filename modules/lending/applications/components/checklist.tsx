import CheckCircleOutlined from '@mui/icons-material/CheckCircleOutlined';
import ErrorOutlineOutlined from '@mui/icons-material/ErrorOutlineOutlined';
import RadioButtonUncheckedOutlined from '@mui/icons-material/RadioButtonUncheckedOutlined';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import type { ChecklistItem } from '../application-rules';

const MARKS = {
  done: { Icon: CheckCircleOutlined, color: 'success.main', said: 'Done' },
  missing: { Icon: ErrorOutlineOutlined, color: 'warning.main', said: 'Missing' },
  check: { Icon: RadioButtonUncheckedOutlined, color: 'text.secondary', said: 'To check' },
} as const;

/** What a draft has and lacks before it is sent for review. */
export function Checklist({ items, edits }: { items: readonly ChecklistItem[]; edits: boolean }) {
  return (
    <Box component="ul" sx={{ m: 0, px: 4.5, pb: 4.5, listStyle: 'none' }}>
      {items.map(({ id, title, text, state, href, linkLabel }) => {
        const { Icon, color, said } = MARKS[state];
        // Opening a page is anybody's; changing something is for who wrote it down.
        const follows = edits || id === 'member' || id === 'finances';
        return (
          <Box
            key={id}
            component="li"
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'start',
              gap: 3,
              py: 3,
              borderBottom: 1,
              borderColor: 'divider',
            }}
          >
            <Icon titleAccess={said} fontSize="small" sx={{ color, mt: 0.5 }} />
            <Box sx={{ flex: '1 1 240px', minWidth: 0 }}>
              <Typography sx={{ fontWeight: 650 }}>{title}</Typography>
              <Typography
                variant="body2"
                sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}
              >
                {text}
              </Typography>
            </Box>
            {href && follows && (
              <Link
                component={NextLink}
                href={href}
                aria-label={`${linkLabel ?? 'Open'}: ${title}`}
                sx={{ fontWeight: 650 }}
              >
                {linkLabel}
              </Link>
            )}
          </Box>
        );
      })}
    </Box>
  );
}
