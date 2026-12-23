import Alert from '@mui/material/Alert';

/** Said wherever a rule could be mistaken for something that posts today. */
export function NotUsedYet() {
  return (
    <Alert severity="info">
      Nothing posts through these rules yet. They take effect when savings, loans and the other
      product modules start using them. Manual journals never use a rule.
    </Alert>
  );
}
