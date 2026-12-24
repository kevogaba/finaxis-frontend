import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { ErrorState } from '@/components/data-display/error-state';
import { ListNavigationProvider } from '@/components/data-display/list-navigation-context';
import {
  ListBusyRegion,
  ListNavigationProgress,
} from '@/components/data-display/list-pending-indicator';
import { ListToolbar, type ToolbarField } from '@/components/data-display/list-toolbar';
import { SectionCard } from '@/components/data-display/section-card';
import { TablePaginationBar } from '@/components/data-display/table-pagination-bar';
import { TruncatedText } from '@/components/data-display/truncated-text';
import type { Loaded } from '@/lib/api/load';
import type { PageMetadata } from '@/lib/api/wire';
import { languageName } from '@/modules/administration/regulatory-profile/profile-rules';
import {
  ACCOUNT_CLASSES,
  ACCOUNT_USAGES,
  BALANCE_WATCH_KINDS,
  CLASSIFICATION_SCHEMES,
  CONTROL_SUBLEDGER_KINDS,
  DESIGNATIONS,
  labelFor,
} from '../../reference-data';
import type { TemplateAccount } from '../template-contract';
import { languagesOf, nameHeading, type TemplateLanguages } from '../template-rules';

const TITLE = 'Accounts in this template';

/** What sets an account apart from an ordinary one, a line each. */
function specialUses(account: TemplateAccount): string[] {
  return [
    ...(account.controlSubledgerKind === null
      ? []
      : [`Control account: ${labelFor(CONTROL_SUBLEDGER_KINDS, account.controlSubledgerKind)}`]),
    ...(account.designation === null ? [] : [labelFor(DESIGNATIONS, account.designation)]),
    ...(account.balanceWatch === null
      ? []
      : [`Balance watch: ${labelFor(BALANCE_WATCH_KINDS, account.balanceWatch)}`]),
    ...(account.isContraAccount ? ['Contra account'] : []),
    ...(account.usage === 'POSTABLE' && !account.manualPostingAllowed ? ['No manual posting'] : []),
  ];
}

function Lines({ values }: { values: readonly string[] }) {
  if (values.length === 0) return '—';
  return values.map((value) => (
    <Typography key={value} variant="body2">
      {value}
    </Typography>
  ));
}

interface TemplateAccountsSectionProps {
  result: Loaded<{ items: TemplateAccount[]; page: PageMetadata }>;
  /** The language the names are in. Omit it to show every language the accounts carry. */
  language?: string;
  /** Offered as a choice when there is more than one. Omit it where the language is settled. */
  languages?: TemplateLanguages;
}

/** The accounts an adoption would create, parents before children, one page at a time. */
export function TemplateAccountsSection({
  result,
  language,
  languages,
}: TemplateAccountsSectionProps) {
  if (!result.ok) {
    return (
      <SectionCard title={TITLE}>
        <ErrorState problem={result.problem} />
      </SectionCard>
    );
  }
  const { items, page } = result.value;
  const fields: ToolbarField[] =
    languages !== undefined && languages.codes.length > 1
      ? [
          {
            kind: 'select',
            name: 'language',
            label: 'Language',
            // The pack's default stands in for "all": the names are always in one language.
            allLabel: languageName(languages.defaultCode),
            options: languages.codes
              .filter((code) => code !== languages.defaultCode)
              .map((code) => ({ value: code, label: languageName(code) })),
          },
        ]
      : [];

  const shown =
    language === undefined ? languagesOf(items.map((account) => account.names)) : [language];
  const countLabel = `${page.totalItems} ${page.totalItems === 1 ? 'account' : 'accounts'}`;

  return (
    <SectionCard title={TITLE} description={fields.length > 0 ? undefined : countLabel}>
      <ListNavigationProvider>
        {fields.length > 0 && (
          <ListToolbar timeZone="UTC" fields={fields} resultLabel={countLabel} />
        )}
        <ListNavigationProgress />
        <ListBusyRegion>
          <TableContainer tabIndex={0} role="region" aria-label={`${TITLE} table`}>
            <Table aria-label={TITLE} sx={{ minWidth: 960 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Code</TableCell>
                  {shown.map((code) => (
                    <TableCell key={code}>{nameHeading(code, shown)}</TableCell>
                  ))}
                  <TableCell>Under</TableCell>
                  <TableCell>Class</TableCell>
                  <TableCell>Usage</TableCell>
                  <TableCell>Special use</TableCell>
                  <TableCell>Reporting lines</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {items.map((account) => (
                  <TableRow key={account.code}>
                    <TableCell sx={{ fontFamily: 'monospace', fontWeight: 700 }}>
                      {account.code}
                    </TableCell>
                    {shown.map((code) => (
                      <TableCell key={code}>
                        <TruncatedText value={account.names[code] ?? '—'} maxWidth={280} />
                      </TableCell>
                    ))}
                    <TableCell sx={{ fontFamily: 'monospace' }}>
                      {account.parentCode ?? '—'}
                    </TableCell>
                    <TableCell>{labelFor(ACCOUNT_CLASSES, account.accountClass)}</TableCell>
                    <TableCell>{labelFor(ACCOUNT_USAGES, account.usage)}</TableCell>
                    <TableCell>
                      <Lines values={specialUses(account)} />
                    </TableCell>
                    <TableCell>
                      <Lines
                        values={account.lines.map(
                          ({ scheme, lineCode }) =>
                            `${labelFor(CLASSIFICATION_SCHEMES, scheme)}: ${lineCode}`,
                        )}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
          {page.totalItems > 0 && <TablePaginationBar page={page} />}
        </ListBusyRegion>
      </ListNavigationProvider>
    </SectionCard>
  );
}
