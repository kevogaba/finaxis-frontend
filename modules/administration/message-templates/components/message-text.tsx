import Typography from '@mui/material/Typography';
import { DescriptionList } from '@/components/data-display/description-list';
import type { MessageTemplate } from '../message-template-contract';

/** A stored text as it was written, line breaks and placeholders included. */
export function MessageText({ template }: { template: MessageTemplate }) {
  const body = (
    <Typography component="span" variant="body2" sx={{ whiteSpace: 'pre-wrap' }}>
      {template.body}
    </Typography>
  );
  return (
    <DescriptionList
      items={[
        ...(template.subject === null ? [] : [{ label: 'Subject', value: template.subject }]),
        { label: 'Message', value: body },
      ]}
    />
  );
}
