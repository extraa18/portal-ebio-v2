// Leading characters that can trigger formula execution or cell breakout in Excel/Calc/Sheets
const RAW_DANGEROUS_PREFIX_RE = /^[=+\-@\t\r\n]/;

// Leading whitespace, ASCII/C1 control characters, BOM, and Unicode zero-width/invisible formatters
const LEADING_IGNORABLE_CHARS_RE =
  /^[\s\u0000-\u001F\u007F-\u009F\u00AD\u034F\u061C\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]+/;

const FORMULA_TRIGGER_RE = /^[=+\-@]/;

/**
 * Escapes a single CSV cell per RFC 4180 while neutralizing spreadsheet formula
 * injection (`=`, `+`, `-`, `@`, TAB, CR, LF) — inspecting raw prefixes BEFORE
 * normalizing `\r` -> `\n` and AFTER stripping leading whitespace, control chars,
 * and zero-width characters (F-32).
 */
export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const raw = String(value);

  const stripped = raw.replace(LEADING_IGNORABLE_CHARS_RE, "");
  const isDangerous = RAW_DANGEROUS_PREFIX_RE.test(raw) || FORMULA_TRIGGER_RE.test(stripped);

  let str = raw.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  if (isDangerous) {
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
