import type { ReactNode } from 'react';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import { PAGE_GAP } from '@/components/data-display/page-stack';

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}

/**
 * Page heading (prototype `.page-heading`): eyebrow, the page's only h1, description, and
 * right-aligned actions. Server-Component-safe — pass
 * `HeaderActions` (or a client component that renders it) as `actions`.
 */
export function PageHeader({ eyebrow, title, description, actions }: PageHeaderProps) {
  return (
    <Box
      sx={{
        display: 'flex',
        flexDirection: { xs: 'column', sm: 'row' },
        alignItems: { xs: 'flex-start', sm: 'flex-end' },
        justifyContent: 'space-between',
        gap: 5,
        mb: PAGE_GAP,
      }}
    >
      <Box sx={{ minWidth: 0 }}>
        {eyebrow && (
          <Typography variant="overline" component="p" sx={{ color: 'text.secondary' }}>
            {eyebrow}
          </Typography>
        )}
        <Typography component="h1" variant="h1" sx={{ mt: 1, mb: 1.25 }}>
          {title}
        </Typography>
        {description && (
          <Typography sx={{ color: 'text.secondary', maxWidth: 730 }}>{description}</Typography>
        )}
      </Box>
      {actions && <Box sx={{ display: 'flex', gap: 2, flexShrink: 0 }}>{actions}</Box>}
    </Box>
  );
}
