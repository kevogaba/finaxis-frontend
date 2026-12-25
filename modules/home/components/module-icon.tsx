import type { ElementType } from 'react';
import Box from '@mui/material/Box';

/** The tinted square a Home card opens with. */
export function ModuleIcon({ icon: Icon }: { icon: ElementType }) {
  return (
    <Box
      component="span"
      sx={{
        width: 42,
        height: 42,
        flexShrink: 0,
        display: 'grid',
        placeItems: 'center',
        borderRadius: 1,
        bgcolor: 'avatar.bg',
        color: 'avatar.fg',
      }}
    >
      <Icon aria-hidden="true" sx={{ fontSize: 22 }} />
    </Box>
  );
}
