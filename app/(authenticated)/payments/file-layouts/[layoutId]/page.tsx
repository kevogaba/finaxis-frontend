import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import TableChartOutlined from '@mui/icons-material/TableChartOutlined';
import { getCurrentContextProfile } from '@/auth/context-service';
import { permissionHolder } from '@/auth/permissions';
import { CopyIdButton } from '@/components/data-display/copy-id-button';
import { DescriptionList } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { RecordHero } from '@/components/data-display/record-hero';
import { SectionCard } from '@/components/data-display/section-card';
import { StatusChip } from '@/components/data-display/status-chip';
import { load } from '@/lib/api/load';
import { getOrganisationTimeZone } from '@/lib/api/lookups';
import { UUID_PATTERN } from '@/lib/api/wire';
import { formatInstant } from '@/lib/format';
import { FileLayoutColumns } from '@/modules/payments/file-layouts/components/file-layout-columns';
import { FileLayoutProblem } from '@/modules/payments/file-layouts/components/file-layout-problem';
import { RetireLayoutAction } from '@/modules/payments/file-layouts/components/retire-layout-action';
import {
  FORMAT_LABELS,
  KIND_LABELS,
  layoutItems,
  LAYOUTS_PATH,
  managesLayouts,
} from '@/modules/payments/file-layouts/file-layout-rules';
import { getFileLayout } from '@/modules/payments/file-layouts/file-layout-service';

export const metadata: Metadata = { title: 'File layout' };

interface FileLayoutPageProps {
  params: Promise<{ layoutId: string }>;
}

export default async function FileLayoutPage({ params }: FileLayoutPageProps) {
  const { layoutId } = await params;
  if (!UUID_PATTERN.test(layoutId)) notFound();
  const selected = await getCurrentContextProfile();
  // The authenticated layout has already sent an unresolved context to selection.
  if (selected.kind !== 'resolved') return null;
  const [result, timeZone] = await Promise.all([
    load(getFileLayout(layoutId)),
    getOrganisationTimeZone(),
  ]);
  if (!result.ok) {
    if (result.problem.code === 'resource_not_found') notFound();
    return <FileLayoutProblem title="File layout" problem={result.problem} />;
  }
  const file = result.value;
  const created = formatInstant(file.createdAt, timeZone);
  const retires = file.status === 'ACTIVE' && managesLayouts(permissionHolder(selected.profile));
  return (
    <>
      <RecordHero
        back={{ href: LAYOUTS_PATH, label: 'Back to file layouts' }}
        avatar={{ kind: 'icon', icon: <TableChartOutlined /> }}
        eyebrow="Payments · File layout"
        title={file.name}
        subtitle={file.code}
        status={<StatusChip value={file.status} />}
        actions={
          retires ? (
            <RetireLayoutAction
              layoutId={file.id}
              name={file.name}
              contextOrganisationId={selected.context.organization.id}
            />
          ) : undefined
        }
      />
      <PageStack>
        <SectionCard
          title="Details"
          description="A layout is never changed. If the file changes, add a new layout and retire this one."
        >
          <DescriptionList
            items={[
              { label: 'Used for', value: KIND_LABELS[file.kind] },
              { label: 'File type', value: FORMAT_LABELS[file.format] },
              { label: `Added (${timeZone})`, value: `${created.date} · ${created.time}` },
              { label: 'Layout ID', value: <CopyIdButton value={file.id} label="Layout ID" /> },
            ]}
          />
        </SectionCard>
        {file.layout === null ? (
          <SectionCard title="How it is written">
            <DescriptionList
              items={[
                {
                  label: 'Columns',
                  value: `Set by the ${FORMAT_LABELS[file.format]} standard`,
                },
              ]}
            />
          </SectionCard>
        ) : (
          <>
            <SectionCard title="Columns">
              <FileLayoutColumns columns={file.layout.columns} />
            </SectionCard>
            <SectionCard title="How it is written">
              <DescriptionList items={layoutItems(file.kind, file.layout)} />
            </SectionCard>
          </>
        )}
      </PageStack>
    </>
  );
}
