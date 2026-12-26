import type { Metadata } from 'next';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { EmptyState } from '@/components/data-display/empty-state';
import { ErrorState } from '@/components/data-display/error-state';
import { ForbiddenState } from '@/components/data-display/forbidden-state';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import NextLink from '@/components/navigation/next-link';
import { PageHeader } from '@/components/shell/page-header';
import { load } from '@/lib/api/load';
import { ImportForm } from '@/modules/members/imports/components/import-form';
import { importHref } from '@/modules/members/imports/import-query';
import { isOpenImport, uploadsImports } from '@/modules/members/imports/import-rules';
import { getLatestImport } from '@/modules/members/imports/import-service';
import { FileDownload } from '@/modules/members/record/components/file-download';

export const metadata: Metadata = { title: 'Import members' };

const STEPS = [
  'Each line is one thing about one member. Its first cell says what: MEMBER, IDENTIFIER, ADDRESS, RELATED_PARTY, EMPLOYMENT or SIGNATORY.',
  'The second cell is always the member number from your old system. It ties the lines of one member together, and the member keeps it.',
  'The layout names the columns of each kind of line, in order. Lines that start with # are notes, and are skipped.',
  'Dates are written as day, month and year: 31-12-2026.',
];

export default async function NewImportPage() {
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const header = (
    <PageHeader
      eyebrow="Members · Imports"
      title="Import members"
      description="Bring members in from an older system. The file is checked first, and somebody else approves it before anybody is added."
    />
  );
  if (!uploadsImports(permissionHolder(selected.profile))) {
    return (
      <>
        {header}
        <Paper>
          <ForbiddenState description="Your role doesn't let you import members." />
        </Paper>
      </>
    );
  }
  const latest = await load(getLatestImport());
  const open = latest.ok && latest.value && isOpenImport(latest.value.status) ? latest.value : null;
  return (
    <>
      {header}
      {!latest.ok ? (
        <Paper>
          <ErrorState problem={latest.problem} />
        </Paper>
      ) : open ? (
        <Paper>
          <EmptyState
            title="Another import is still open"
            description="One import is open at a time. It has to be finished or withdrawn before you can upload another file."
            action={
              <Button component={NextLink} href={importHref(open.id)} variant="outlined">
                See the open import
              </Button>
            }
          />
        </Paper>
      ) : (
        <PageStack>
          <SectionCard
            title="Before you start"
            actions={
              <FileDownload
                path="/api/tenant/member-imports/template"
                name="the layout"
                fileName="member-import-template"
                refusals={{ forbidden: "Your role doesn't let you have the layout." }}
              />
            }
          >
            <Box component="ul" sx={{ m: 0, pl: 9, pr: 4, py: 3, typography: 'body2' }}>
              {STEPS.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </Box>
          </SectionCard>
          <SectionCard title="File">
            <ImportForm contextOrganisationId={selected.context.organization.id} />
          </SectionCard>
        </PageStack>
      )}
    </>
  );
}
