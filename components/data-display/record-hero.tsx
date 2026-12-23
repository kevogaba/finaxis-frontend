import type { ReactNode } from 'react';
import ArrowBack from '@mui/icons-material/ArrowBack';
import InfoOutlined from '@mui/icons-material/InfoOutlined';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import NextLink from '@/components/navigation/next-link';
import { initialsOf } from '@/components/shell/initials';
import { PAGE_GAP } from './page-stack';

/** A person gets initials in a circle; anything else an icon in a rounded square (prototype
 * `.record-avatar`). */
export type RecordAvatar = { kind: 'person'; name: string } | { kind: 'icon'; icon: ReactNode };

interface RecordHeroProps {
  /** e.g. `{ href: '/admin/branches', label: 'Back to branches' }`. */
  back?: { href: string; label: string };
  avatar: RecordAvatar;
  /** e.g. `Administration · Branch record`. */
  eyebrow: string;
  /** The page's only h1. */
  title: string;
  subtitle?: string;
  /** Status chips, e.g. `<StatusChip value={branch.status} />`. */
  status?: ReactNode;
  /** Header actions: `HeaderActions`, or a client component that renders it. */
  actions?: ReactNode;
  /** Why the next step isn't yours to take ("You proposed this rate, so someone else must approve
   * or reject it."). Only for a block the reader can act on, never for a plain lack of access. */
  note?: string;
}

/**
 * Record page header (prototype `.record-hero`, spec §9): back link, identity, status, actions and
 * the note under them. It brings the page gap below itself.
 * Server-Component-safe — every slot is an element, never a callback.
 */
export function RecordHero({
  back,
  avatar,
  eyebrow,
  title,
  subtitle,
  status,
  actions,
  note,
}: RecordHeroProps) {
  const person = avatar.kind === 'person';
  return (
    <>
      {back && (
        <Link
          component={NextLink}
          href={back.href}
          underline="hover"
          sx={{
            minHeight: 36,
            mb: 2.5,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 1.75,
            fontWeight: 700,
          }}
        >
          <ArrowBack fontSize="small" />
          {back.label}
        </Link>
      )}
      <Paper sx={{ mb: PAGE_GAP, overflow: 'hidden' }}>
        <Box
          sx={{
            minHeight: 112,
            px: 5,
            py: 4.5,
            display: 'flex',
            flexDirection: { xs: 'column', md: 'row' },
            alignItems: { xs: 'stretch', md: 'center' },
            justifyContent: 'space-between',
            gap: { xs: 4, md: 6 },
          }}
        >
          <Box sx={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: 3.75 }}>
            <Avatar
              aria-hidden
              variant={person ? 'circular' : 'rounded'}
              sx={{
                flexShrink: 0,
                width: 58,
                height: 58,
                fontSize: '1.125rem',
                fontWeight: 800,
                borderRadius: person ? undefined : 2,
                bgcolor: person ? 'avatar.bg' : 'status.infoBg',
                color: person ? 'avatar.fg' : 'primary.main',
              }}
            >
              {person ? initialsOf(avatar.name) : avatar.icon}
            </Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="overline" component="p" sx={{ color: 'text.secondary' }}>
                {eyebrow}
              </Typography>
              <Box
                sx={{
                  my: 1,
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: '4px 12px',
                }}
              >
                <Typography
                  component="h1"
                  variant="h2"
                  sx={{ minWidth: 0, overflowWrap: 'anywhere' }}
                >
                  {title}
                </Typography>
                {status}
              </Box>
              {subtitle && (
                <Typography sx={{ color: 'text.secondary', overflowWrap: 'anywhere' }}>
                  {subtitle}
                </Typography>
              )}
            </Box>
          </Box>
          {actions && (
            // Empty when nothing is open to this person: no gap where buttons would be.
            <Box sx={{ flexShrink: 0, '&:empty': { display: 'none' } }}>{actions}</Box>
          )}
        </Box>
        {note && (
          <Box
            sx={{
              px: 5,
              py: 3,
              display: 'flex',
              alignItems: 'center',
              gap: 2,
              borderTop: 1,
              borderColor: 'divider',
              bgcolor: 'status.infoBg',
            }}
          >
            <InfoOutlined aria-hidden fontSize="small" sx={{ color: 'info.main' }} />
            <Typography variant="body2">{note}</Typography>
          </Box>
        )}
      </Paper>
    </>
  );
}
