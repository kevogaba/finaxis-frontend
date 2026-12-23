import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { formatBusinessDate } from '@/lib/format';
import { DescriptionList } from '@/components/data-display/description-list';
import { PageStack } from '@/components/data-display/page-stack';
import { SectionCard } from '@/components/data-display/section-card';
import type { RegulatoryProfile } from '../profile-contract';
import {
  formatParameterValue,
  LANGUAGE_NOTE,
  languageLabel,
  marketName,
  NO_PARAMETERS,
  parameterLabel,
  sortedParameters,
  versionEndLabel,
} from '../profile-rules';

/**
 * The read-only regulatory profile: the pack in force, its languages and its parameters. Nothing
 * here changes the profile, and no parameter is looked up by country.
 */
export function RegulatoryProfileView({ profile }: { profile: RegulatoryProfile }) {
  const parameters = sortedParameters(profile.parameters);
  return (
    <PageStack>
      <SectionCard title="Regulatory pack" description="The rules that apply to your institution.">
        <DescriptionList
          items={[
            { label: 'Pack', value: profile.pack.name },
            { label: 'Pack code', value: profile.pack.code },
            { label: 'Regulator', value: profile.pack.regulator },
            { label: 'Licence class', value: profile.pack.licenceClass },
            { label: 'Market', value: marketName(profile.marketCode) },
            { label: 'Business date', value: formatBusinessDate(profile.businessDate, 'short') },
            { label: 'Version', value: String(profile.version.versionNumber) },
            {
              label: 'In force from',
              value: formatBusinessDate(profile.version.effectiveFrom, 'short'),
            },
            { label: 'In force to', value: versionEndLabel(profile.version.effectiveTo) },
          ]}
        />
      </SectionCard>

      <SectionCard title="Languages" description={LANGUAGE_NOTE}>
        <Stack component="ul" spacing={1} sx={{ m: 0, px: 4.5, py: 2, listStyle: 'none' }}>
          {profile.supportedLanguages.map((code) => (
            <Typography key={code} component="li" variant="body2">
              {languageLabel(code, profile.defaultLanguage)}
            </Typography>
          ))}
        </Stack>
      </SectionCard>

      <SectionCard
        title="Parameters"
        description="The values this pack version sets, each with the source it cites."
      >
        {parameters.length === 0 ? (
          <Typography variant="body2" sx={{ color: 'text.secondary', px: 4.5, py: 2 }}>
            {NO_PARAMETERS}
          </Typography>
        ) : (
          // Keyboard-scrollable at a narrow width (the sibling tables' region pattern).
          <TableContainer tabIndex={0} role="region" aria-label="Parameters table">
            <Table size="small" aria-label="Parameters" sx={{ minWidth: 560 }}>
              <TableHead>
                <TableRow>
                  <TableCell>Parameter</TableCell>
                  <TableCell>Value</TableCell>
                  <TableCell>Source</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {parameters.map((parameter) => (
                  <TableRow key={parameter.key}>
                    <TableCell>{parameterLabel(parameter.key)}</TableCell>
                    <TableCell sx={{ overflowWrap: 'anywhere' }}>
                      {formatParameterValue(parameter.value, parameter.valueType)}
                    </TableCell>
                    <TableCell sx={{ overflowWrap: 'anywhere' }}>
                      {parameter.sourceCitation}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </SectionCard>
    </PageStack>
  );
}
