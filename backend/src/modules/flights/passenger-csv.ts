/**
 * Minimal CSV writer for the FLT-29 passenger export (no dependency needed).
 * - RFC 4180: values containing a comma, double quote, CR or LF are wrapped in double quotes, and inner double
 *   quotes are doubled. Records end with CRLF.
 * - Formula injection: values starting with =, +, -, @, a tab or a carriage return are prefixed with a single quote,
 *   so spreadsheet applications show them as text instead of evaluating them.
 * - The file starts with a UTF-8 byte order mark so spreadsheet applications detect UTF-8 (e.g. Arabic names).
 */
const FORMULA_START = /^[=+\-@\t\r]/;
const NEEDS_QUOTES = /[",\r\n]/;
export const UTF8_BOM = '﻿';

export function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? '' : String(value);
  if (FORMULA_START.test(text)) text = `'${text}`;
  if (NEEDS_QUOTES.test(text)) text = `"${text.replace(/"/g, '""')}"`;
  return text;
}

/** A complete CSV document: BOM, header row, then one record per row, each terminated by CRLF. */
export function toCsv(header: readonly string[], rows: readonly (readonly (string | number | null | undefined)[])[]): string {
  return UTF8_BOM + [header, ...rows].map((row) => `${row.map(csvCell).join(',')}\r\n`).join('');
}
