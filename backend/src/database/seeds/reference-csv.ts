import { readFile } from 'node:fs/promises';

/** Parses RFC 4180 CSV text (quoted fields, escaped quotes, CRLF/LF, optional BOM) into rows. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  const input = text.replace(/^﻿/, '');

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (inQuotes) {
      if (char === '"' && input[i + 1] === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  if (inQuotes) throw new Error('CSV contains an unterminated quoted field');
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ''));
}

/**
 * Reads a reference CSV whose header must exactly match `columns`, returning one record per row.
 * Every value is trimmed and must be non-empty.
 */
export async function readReferenceCsv<K extends string>(
  filePath: string,
  columns: readonly K[],
): Promise<Record<K, string>[]> {
  const [header, ...rows] = parseCsv(await readFile(filePath, 'utf8'));
  const actual = (header ?? []).map((cell) => cell.trim());
  if (actual.length !== columns.length || actual.some((cell, index) => cell !== columns[index])) {
    throw new Error(
      `${filePath} must have header "${columns.join(',')}" but has "${actual.join(',')}"`,
    );
  }

  return rows.map((cells, index) => {
    const line = index + 2;
    if (cells.length !== columns.length) {
      throw new Error(`${filePath} line ${line} has ${cells.length} fields; expected ${columns.length}`);
    }
    const record = {} as Record<K, string>;
    columns.forEach((column, position) => {
      const value = cells[position].trim();
      if (!value) throw new Error(`${filePath} line ${line} is missing ${column}`);
      record[column] = value;
    });
    return record;
  });
}
