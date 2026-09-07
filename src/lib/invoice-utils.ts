/**
 * Resolves template variables in an invoice or quote prefix.
 *
 * `{year}` -> four digits, `{month}` -> two digits.
 *
 * `{month}` is here because two paths -- the work-order draft and the
 * inspection conversion -- hand-rolled the substitution while every caller of
 * this function left the literal text `{month}` in the number. A workshop
 * configuring one template got different numbers depending on which screen
 * created the invoice.
 */
export function resolveInvoicePrefix(prefix: string): string {
  const now = new Date();
  return prefix
    .replace(/\{year\}/g, String(now.getFullYear()))
    .replace(/\{month\}/g, String(now.getMonth() + 1).padStart(2, "0"));
}

/**
 * Parse a client-supplied date string for persistence. Returns undefined when
 * missing, unparseable, or outside 1900-2100, so malformed input can never
 * reach the database (out-of-range timestamps break rendering later).
 */
export function toSafeDate(value: string | undefined | null): Date | undefined {
  if (!value) return undefined;
  const d = new Date(value);
  if (isNaN(d.getTime())) return undefined;
  const year = d.getFullYear();
  return year >= 1900 && year <= 2100 ? d : undefined;
}

/**
 * The date an invoice is presented with: an explicitly set invoice date
 * wins over the scheduled start, which wins over the service date.
 * Matches what the invoice PDF and share views print.
 */
export function effectiveInvoiceDate(record: {
  invoiceDate?: Date | string | null;
  startDateTime?: Date | string | null;
  serviceDate: Date | string;
}): Date {
  return new Date(record.invoiceDate ?? record.startDateTime ?? record.serviceDate);
}
