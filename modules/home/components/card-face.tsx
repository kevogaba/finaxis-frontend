import type { ElementType, ReactNode } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { ModuleIcon } from './module-icon';

/** A card's icon, name and one line. Phrasing content only: it sits inside a link or a button. */
export function CardFace({
  icon,
  name,
  line,
}: {
  icon: ElementType;
  name: string;
  line: ReactNode;
}) {
  return (
    <>
      <ModuleIcon icon={icon} />
      <Box component="span" sx={{ minWidth: 0, display: 'grid', gap: 0.5 }}>
        <Typography component="span" variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.3 }}>
          {name}
        </Typography>{' '}
        <Typography component="span" variant="body2" sx={{ color: 'text.secondary' }}>
          {line}
        </Typography>
      </Box>
    </>
  );
}

/** The face's row, filling the card's link or button. */
export const CARD_FACE_SX = {
  flexGrow: 1,
  minWidth: 0,
  minHeight: 78,
  p: 4,
  display: 'flex',
  justifyContent: 'flex-start',
  alignItems: 'center',
  gap: 3.5,
  textAlign: 'left',
  borderRadius: 1,
} as const;
