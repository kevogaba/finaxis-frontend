import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Typography from '@mui/material/Typography';
import { SectionCard } from '@/components/data-display/section-card';
import { humanizeEnum } from '@/components/data-display/status-chip';
import NextLink from '@/components/navigation/next-link';
import type { MemberAddress } from '../member-record-contract';
import { addressLines } from '../member-record-rules';

const TYPES: readonly string[] = ['PHYSICAL', 'POSTAL'];

/** A member's physical and postal address, each in its own card, then any type the platform adds. */
export function AddressCards({
  addresses,
  editHref,
}: {
  addresses: readonly MemberAddress[];
  /** Where each address has its form, `<editHref>/physical`; none for a reader who can't change them. */
  editHref?: string;
}) {
  const others = addresses.map(({ type }) => type).filter((type) => !TYPES.includes(type));
  return [...TYPES, ...others].map((type) => {
    const address = addresses.find((candidate) => candidate.type === type);
    const title = `${humanizeEnum(type)} address`;
    const verb = address ? 'Edit' : 'Add';
    return (
      <SectionCard
        key={type}
        title={title}
        actions={
          editHref !== undefined &&
          TYPES.includes(type) && (
            <Button
              component={NextLink}
              href={`${editHref}/${type.toLowerCase()}`}
              variant="outlined"
              aria-label={`${verb} ${title.toLowerCase()}`}
              sx={{ minHeight: 44 }}
            >
              {verb}
            </Button>
          )
        }
      >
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
