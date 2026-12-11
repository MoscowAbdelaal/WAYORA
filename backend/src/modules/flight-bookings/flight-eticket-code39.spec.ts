import { encodeCode39 } from './flight-eticket-code39';

describe('Code 39 e-ticket booking reference barcode', () => {
  it('encodes a booking reference between start/stop symbols with alternating bars and spaces', () => {
    const elements = encodeCode39('A6RA6QPW');

    // A Code 39 character uses nine alternating elements; inter-character gaps are white.
    expect(elements).toHaveLength(10 * 9 + 9);
    for (let index = 0; index < elements.length; index += 1) {
      if ((index + 1) % 10 !== 0 || index === elements.length - 1) {
        expect(elements[index].isBar).toBe(index % 2 === 0);
      } else {
        expect(elements[index]).toEqual({ isBar: false, isWide: false });
      }
    }
    expect(elements.slice(0, 9).map(({ isWide }) => Number(isWide))).toEqual([
      0, 1, 0, 0, 1, 0, 1, 0, 0,
    ]);
    expect(elements.slice(-9).map(({ isWide }) => Number(isWide))).toEqual([
      0, 1, 0, 0, 1, 0, 1, 0, 0,
    ]);
  });

  it('rejects unsupported data rather than producing a misleading barcode', () => {
    expect(() => encodeCode39('K7QM2XW?')).toThrow('Unsupported Code 39 character');
    expect(() => encodeCode39('A*B')).toThrow('Invalid Code 39 value');
  });
});
