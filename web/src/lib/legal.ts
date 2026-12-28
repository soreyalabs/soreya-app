/**
 * Who runs SOREYA, as named in the Terms, Privacy Policy and Refund Policy. Until the operator fills
 * this in, the three pages answer 404 and nothing links to them. mainnet-check.mjs fails while they are missing.
 */
export const OPERATOR: { name: string; country: string; email: string } | null = null;
export const LEGAL_DATE = "27 December 2026";
/** The most days a refund may take after it is asked for. */
export const REFUND_DAYS = 7;
