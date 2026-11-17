import { UTF8_BOM, csvCell, toCsv } from './passenger-csv';

describe('passenger CSV (FLT-29)', () => {
  it.each([
    ['plain', 'plain'],
    ['Smith, John', '"Smith, John"'],
    ['The "Rock"', '"The ""Rock"""'],
    ['line\nbreak', '"line\nbreak"'],
    ['carriage\r\nreturn', '"carriage\r\nreturn"'],
    ['محمد', 'محمد'],
  ])('escapes %j per RFC 4180 as %j', (value, expected) => {
    expect(csvCell(value)).toBe(expected);
  });

  it.each([
    ['=SUM(A1:A2)', "'=SUM(A1:A2)"],
    ['+201234', "'+201234"],
    ['-5', "'-5"],
    ['@cmd', "'@cmd"],
    ['\tTab', "'\tTab"],
    ['\rReturn', '"\'\rReturn"'],
    ['=HYPERLINK("http://x","y")', '"\'=HYPERLINK(""http://x"",""y"")"'],
  ])('neutralises the formula-like value %j as %j', (value, expected) => {
    expect(csvCell(value)).toBe(expected);
  });

  it('leaves values that only contain formula characters later on untouched', () => {
    expect(csvCell('Al-Masri')).toBe('Al-Masri');
    expect(csvCell('a=b')).toBe('a=b');
  });

  it('writes empty cells for null and undefined', () => {
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
  });

  it('builds a BOM-prefixed document with CRLF after every record, header only when there are no rows', () => {
    expect(toCsv(['A', 'B'], [])).toBe(`${UTF8_BOM}A,B\r\n`);
    expect(toCsv(['A', 'B'], [['1', 'x,y'], [null, '2']])).toBe(`${UTF8_BOM}A,B\r\n1,"x,y"\r\n,2\r\n`);
  });
});
