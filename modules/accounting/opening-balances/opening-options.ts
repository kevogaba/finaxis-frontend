/** The editor's option shapes, apart from the server-only reads that build them. */

export interface OpeningAccountOption {
  id: string;
  code: string;
  name: string;
  currencyCode: string;
  /** Needs sub-ledger detail that nothing provides yet, so submit refuses it: warned about early. */
  isControl: boolean;
  /** `false` for an account a saved line names that a line may no longer use. */
  available: boolean;
}

export interface OpeningBranchOption {
  id: string;
  name: string;
  /** `false` for a branch a saved line names that isn't active, or isn't in the bounded read. */
  available: boolean;
}
