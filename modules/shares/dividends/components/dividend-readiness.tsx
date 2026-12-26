import CheckCircleOutlined from '@mui/icons-material/CheckCircleOutlined';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import RadioButtonUncheckedOutlined from '@mui/icons-material/RadioButtonUncheckedOutlined';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';
import type { ReadinessItem } from '../dividend-rules';

const STATES = {
  done: { icon: <CheckCircleOutlined />, color: 'success.main', word: 'Done' },
  missing: { icon: <RadioButtonUncheckedOutlined />, color: 'warning.main', word: 'Missing' },
  later: { icon: <InfoOutlined />, color: 'text.secondary', word: 'When you submit' },
} as const;

const stateOf = ({ done }: ReadinessItem) =>
  STATES[done === null ? 'later' : done ? 'done' : 'missing'];

/** What stands before a draft's submission, each with its state in words. Server Component. */
export function DividendReadiness({
  items,
  evidenceAction,
}: {
  items: readonly ReadinessItem[];
  /** Beside the proof of capital: attach it, replace it. */
  evidenceAction?: ReactNode;
}) {
  return (
    <Box
      component="ul"
      aria-label="Before submitting"
      sx={{ listStyle: 'none', m: 0, px: 4.5, pb: 4.5 }}
    >
      {items.map((item) => {
        const { icon, color, word } = stateOf(item);
        return (
          <Box
            key={item.id}
            component="li"
            sx={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'flex-start',
              gap: 3,
              py: 3,
              borderBottom: 1,
              borderColor: 'divider',
            }}
          >
            <Box aria-hidden sx={{ color, display: 'flex' }}>
              {icon}
            </Box>
            <Box sx={{ flex: '1 1 220px', minWidth: 0 }}>
              <Typography variant="body1" sx={{ fontWeight: 650 }}>
                {item.label}
              </Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                {`${word}. ${item.detail}`}
              </Typography>
            </Box>
            {item.id === 'evidence' && evidenceAction}
          </Box>
        );
      })}
    </Box>
  );
}
