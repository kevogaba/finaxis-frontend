'use client';

import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';

const NUMBER = new Intl.NumberFormat('en-GB');

interface CountCellProps {
  /** `null`: the platform withheld the count because the caller may not list what it counts. */
  value: number | null;
  /** Why the count is withheld, e.g. `Needs permission to view users`. Plain text. Omit it for a
   * count that is never `null`. */
  deniedLabel?: string;
}

/**
 * A count in a table cell (BG-15): tabular numerals, or "—" for a withheld count. The dash is
 * focusable and its accessible name is the reason, so keyboard and screen-reader users get the
 * tooltip's text too. A Client Component taking only primitives: MUI's Tooltip clones its child,
 * which a Server Component's pre-built element would break (AGENTS.md). Put it inside a
 * right-aligned cell.
 */
export function CountCell({ value, deniedLabel }: CountCellProps) {
  if (value !== null) {
    return (
      <Typography component="span" variant="body2" sx={{ fontVariantNumeric: 'tabular-nums' }}>
        {NUMBER.format(value)}
      </Typography>
    );
  }
  return (
    <Tooltip title={deniedLabel ?? 'Not available'}>
      {/* MUI names the child by the tooltip title (aria-label), so the role is what makes that
          name read; tabIndex lets a keyboard reach the tooltip. */}
      <Typography component="span" variant="body2" role="img" tabIndex={0}>
        —
      </Typography>
    </Tooltip>
  );
}
