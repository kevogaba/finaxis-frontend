'use client';

import { useId, useState, type ReactNode } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import ExpandLessOutlined from '@mui/icons-material/ExpandLessOutlined';
import ExpandMoreOutlined from '@mui/icons-material/ExpandMoreOutlined';
import NextLink from '@/components/navigation/next-link';
import { TENANT_MODULES, type HomeModule } from '../tenant-modules';
import { CARD_FACE_SX, CardFace } from './card-face';

export interface BoardModule extends HomeModule {
  /** What waits for the person, or the description. */
  line: ReactNode;
  /** The link to that work, at the top of the open card. */
  action: ReactNode;
}

const LINK_SX = {
  display: 'flex',
  alignItems: 'center',
  minHeight: 44,
  borderTop: 1,
  borderColor: 'divider',
  typography: 'body2',
} as const;

function ModuleCard({
  module,
  open,
  onToggle,
}: {
  module: BoardModule;
  open: boolean;
  onToggle: () => void;
}) {
  const panelId = useId();
  const icon = TENANT_MODULES.find(({ id }) => id === module.id)?.icon;
  const name = `Quick links for ${module.name}`;
  return (
    <Paper component="li" sx={{ '&:hover': { borderColor: 'primary.main' } }}>
      <Box sx={{ display: 'flex', alignItems: 'center' }}>
        <ButtonBase component={NextLink} href={module.href} sx={CARD_FACE_SX}>
          {icon && <CardFace icon={icon} name={module.name} line={module.line} />}
        </ButtonBase>
        {module.links.length > 0 && (
          <IconButton
            aria-label={name}
            aria-expanded={open}
            aria-controls={open ? panelId : undefined}
            onClick={onToggle}
            sx={{ width: 44, height: 44, mr: 2, flexShrink: 0 }}
          >
            {open ? <ExpandLessOutlined /> : <ExpandMoreOutlined />}
          </IconButton>
        )}
      </Box>
      {open && (
        <Box id={panelId} role="group" aria-label={name} sx={{ px: 4, pb: 2 }}>
          {module.action}
          <Box sx={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: 3 }}>
            {module.links.map(({ href, label }) => (
              <Link key={href} component={NextLink} href={href} underline="hover" sx={LINK_SX}>
                {label}
              </Link>
            ))}
            {module.pageCount !== undefined && (
              <Link component={NextLink} href={module.href} underline="hover" sx={LINK_SX}>
                {`All ${module.pageCount} pages`}
              </Link>
            )}
          </Box>
        </Box>
      )}
    </Paper>
  );
}

/** The modules a person can open: a card opens its module, and only its arrow opens the card. */
export function ModuleBoard({
  modules,
  labelledBy,
}: {
  modules: readonly BoardModule[];
  labelledBy: string;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <Box
      component="ul"
      role="list"
      aria-labelledby={labelledBy}
      sx={{
        listStyle: 'none',
        m: 0,
        p: 0,
        display: 'grid',
        gridTemplateColumns: {
          xs: 'minmax(0, 1fr)',
          sm: 'repeat(2, minmax(0, 1fr))',
          md: 'repeat(3, minmax(0, 1fr))',
        },
        // An open card must not stretch the others in its row.
        alignItems: 'start',
        gap: 4,
      }}
    >
      {modules.map((module) => (
        <ModuleCard
          key={module.id}
          module={module}
          open={openId === module.id}
          onToggle={() => {
            setOpenId((current) => (current === module.id ? null : module.id));
          }}
        />
      ))}
    </Box>
  );
}
