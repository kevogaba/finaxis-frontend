import CheckCircleOutlined from '@mui/icons-material/CheckCircleOutlined';
import RadioButtonUncheckedOutlined from '@mui/icons-material/RadioButtonUncheckedOutlined';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import type { ReactNode } from 'react';

interface Step {
  id: string;
  label: string;
  done: boolean;
  detail: string;
}

/** What is done and what is left, each step with its state in words. Server Component. */
export function Steps({
  label,
  steps,
  minuteAction,
}: {
  label: string;
  steps: readonly Step[];
  /** Beside the minute: download it, attach it. */
  minuteAction?: ReactNode;
}) {
  return (
    <Box component="ul" aria-label={label} sx={{ listStyle: 'none', m: 0, px: 4.5, pb: 4.5 }}>
      {steps.map(({ id, label: name, done, detail }) => (
        <Box
          key={id}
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
          <Box aria-hidden sx={{ color: done ? 'success.main' : 'warning.main', display: 'flex' }}>
            {done ? <CheckCircleOutlined /> : <RadioButtonUncheckedOutlined />}
          </Box>
          <Box sx={{ flex: '1 1 220px', minWidth: 0 }}>
            <Typography variant="body1" sx={{ fontWeight: 650 }}>
              {name}
            </Typography>
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              {`${done ? 'Done' : 'Not yet'}. ${detail}`}
            </Typography>
          </Box>
          {id === 'minute' && minuteAction}
        </Box>
      ))}
    </Box>
  );
}
