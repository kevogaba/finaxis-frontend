import Box from '@mui/material/Box';
import List from '@mui/material/List';
import ListItem from '@mui/material/ListItem';
import ListItemText from '@mui/material/ListItemText';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';

export interface CapabilityItem {
  label: string;
  detail: string;
}

interface CapabilitiesCardProps {
  capabilities: readonly CapabilityItem[];
}

/** The "What you can do" card: the holder's accounting capability groups, or a sentence when none. */
export function CapabilitiesCard({ capabilities }: CapabilitiesCardProps) {
  return (
    <SectionCard
      title="What you can do"
      description="The accounting actions and reads your role allows in this context. The backend checks each one again when you act."
    >
      {capabilities.length === 0 ? (
        <Box sx={{ px: 4, py: 3 }}>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            No capabilities are listed for your role in this context yet.
          </Typography>
        </Box>
      ) : (
        <List disablePadding>
          {capabilities.map((capability) => (
            <ListItem key={capability.label} divider sx={{ px: 4, py: 2.5 }}>
              <ListItemText
                primary={capability.label}
                secondary={capability.detail}
                slotProps={{ primary: { variant: 'body1' }, secondary: { variant: 'body2' } }}
              />
            </ListItem>
          ))}
        </List>
      )}
    </SectionCard>
  );
}
