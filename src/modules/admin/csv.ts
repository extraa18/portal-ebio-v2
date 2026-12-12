/**
 * Escapes a single CSV cell per RFC 4180 while neutralizing spreadsheet formula
 * injection (`=`, `+`, `-`, `@`, tab, CR) so exported LPJ reports are safe in Excel/Sheets.
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  let str = String(value).replace(/\r\n/g, "\n").replace(/\r/g, "\n");

  if (/^[=+\-@\t]/.test(str)) {
    str = `'${str}`;
  }

  if (/[",\n]/.test(str)) {
    return `"${str.replaceAll('"', '""')}"`;
  }
  return str;
}

/**
 * Builds a UTF-8 BOM CSV string ready to open cleanly in Microsoft Excel and Google Sheets.
 */
export function buildCsvDocument(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<unknown>>,
): string {
  const headerLine = headers.map((h) => escapeCsvCell(h)).join(",");
  const dataLines = rows.map((row) => row.map((cell) => escapeCsvCell(cell)).join(","));
  return `\uFEFF${[headerLine, ...dataLines].join("\r\n")}\r\n`;
}
