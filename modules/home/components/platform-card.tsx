'use client';

import { useState } from 'react';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import DomainOutlined from '@mui/icons-material/DomainOutlined';
import { useToast } from '@/components/providers/toast-provider';
import { useOpenPlatform } from '@/components/shell/use-open-platform';
import { CARD_FACE_SX, CardFace } from './card-face';

/** Platform administration, apart from the society's modules: opening it leaves the society. */
export function PlatformCard({
  platformOrganisationId,
  platformName,
  organisationName,
}: {
  platformOrganisationId: string;
  platformName: string;
  organisationName: string;
}) {
  const openPlatform = useOpenPlatform(platformOrganisationId);
  const notify = useToast();
  const [opening, setOpening] = useState(false);

  const open = async () => {
    setOpening(true);
    const opened = await openPlatform(platformName);
    setOpening(false);
    if (!opened) notify("Platform administration couldn't be opened. Try again.", 'error');
  };

  return (
    <Box component="section" aria-labelledby="outside-heading" sx={{ display: 'grid', gap: 3 }}>
      <Typography id="outside-heading" component="h2" variant="h5">
        Outside this SACCO
      </Typography>
      <Paper sx={{ maxWidth: 440, '&:hover': { borderColor: 'primary.main' } }}>
        <ButtonBase
          disabled={opening}
          onClick={() => {
            void open();
          }}
          sx={{ ...CARD_FACE_SX, width: '100%' }}
        >
          <CardFace
            icon={DomainOutlined}
            name="Platform administration"
            line={
              opening ? 'Opening…' : `Leaves ${organisationName} and opens the Finaxis platform`
            }
          />
        </ButtonBase>
      </Paper>
    </Box>
  );
}
