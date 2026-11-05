import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseCsv, readReferenceCsv } from './reference-csv';

describe('reference CSV loader', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'wayora-csv-'));
  });

  afterEach(async () => rm(dir, { recursive: true, force: true }));

  it('parses quoted fields, escaped quotes, CRLF line endings, and a BOM', () => {
    expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
    ]);
  });

  it('rejects an unterminated quoted field', () => {
    expect(() => parseCsv('a\n"open')).toThrow(/unterminated/);
  });

  it('maps rows to records using the exact expected header', async () => {
    const file = join(dir, 'Cities.csv');
    await writeFile(file, 'city_id,name,country_code\ncairo, Cairo ,EG\n');
    await expect(readReferenceCsv(file, ['city_id', 'name', 'country_code'] as const)).resolves.toEqual([
      { city_id: 'cairo', name: 'Cairo', country_code: 'EG' },
    ]);
  });

  it('rejects a header that differs from the official columns', async () => {
    const file = join(dir, 'Cities.csv');
    await writeFile(file, 'id,name,country\ncairo,Cairo,EG\n');
    await expect(readReferenceCsv(file, ['city_id', 'name', 'country_code'] as const)).rejects.toThrow(/must have header/);
  });

  it('rejects rows with missing values or the wrong field count', async () => {
    const file = join(dir, 'Cities.csv');
    await writeFile(file, 'city_id,name,country_code\ncairo,,EG\n');
    await expect(readReferenceCsv(file, ['city_id', 'name', 'country_code'] as const)).rejects.toThrow(/line 2 is missing name/);

    await writeFile(file, 'city_id,name,country_code\ncairo,Cairo\n');
    await expect(readReferenceCsv(file, ['city_id', 'name', 'country_code'] as const)).rejects.toThrow(/2 fields; expected 3/);
  });
});
