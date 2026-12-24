import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';
import { humanizeEnum } from '@/components/data-display/status-chip';
import type { MemberAddress } from '../member-record-contract';
import { addressLines } from '../member-record-rules';

const TYPES: readonly string[] = ['PHYSICAL', 'POSTAL'];

/** A member's physical and postal address, each in its own card, then any type the platform adds. */
export function AddressCards({ addresses }: { addresses: readonly MemberAddress[] }) {
  const others = addresses.map(({ type }) => type).filter((type) => !TYPES.includes(type));
  return [...TYPES, ...others].map((type) => {
    const address = addresses.find((candidate) => candidate.type === type);
    return (
      <SectionCard key={type} title={`${humanizeEnum(type)} address`}>
        <Box sx={{ px: 4, py: 4 }}>
          {address ? (
            addressLines(address).map((line, index) => (
              <Typography key={`${String(index)} ${line}`} sx={{ overflowWrap: 'anywhere' }}>
                {line}
              </Typography>
            ))
          ) : (
            <Typography variant="body2" sx={{ color: 'text.secondary' }}>
              None recorded.
            </Typography>
          )}
        </Box>
      </SectionCard>
    );
  });
}
