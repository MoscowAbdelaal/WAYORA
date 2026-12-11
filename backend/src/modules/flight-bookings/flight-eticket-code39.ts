/** A Code 39 element is a black bar or white space with a narrow or wide width. */
export interface Code39Element {
  isBar: boolean;
  isWide: boolean;
}

// Code 39's nine least-significant bits describe alternating bar/space widths.
// The ticket booking reference alphabet is a supported subset of the Code 39 alphabet.
const ENCODINGS: Readonly<Record<string, number>> = {
  '0': 0x034, '1': 0x121, '2': 0x061, '3': 0x160, '4': 0x031,
  '5': 0x130, '6': 0x070, '7': 0x025, '8': 0x124, '9': 0x064,
  A: 0x109, B: 0x049, C: 0x148, D: 0x019, E: 0x118,
  F: 0x058, G: 0x00d, H: 0x10c, I: 0x04c, J: 0x01c,
  K: 0x103, L: 0x043, M: 0x142, N: 0x013, O: 0x112,
  P: 0x052, Q: 0x007, R: 0x106, S: 0x046, T: 0x016,
  U: 0x181, V: 0x0c1, W: 0x1c0, X: 0x091, Y: 0x0d0, Z: 0x190,
  '-': 0x085, '.': 0x184, ' ': 0x0c4, '$': 0x0a8, '/': 0x0a2,
  '+': 0x08a, '%': 0x02a,
  '*': 0x094,
};

/** Return Code 39's alternating bars and spaces, including its start/stop sentinels. */
export function encodeCode39(value: string): Code39Element[] {
  if (!value || value.includes('*')) throw new Error('Invalid Code 39 value');
  const framed = `*${value}*`;
  const elements: Code39Element[] = [];

  for (const [characterIndex, character] of [...framed].entries()) {
    const encoding = ENCODINGS[character];
    if (encoding === undefined) throw new Error('Unsupported Code 39 character');
    for (let index = 8; index >= 0; index -= 1) {
      elements.push({ isBar: index % 2 === 0, isWide: (encoding & (1 << index)) !== 0 });
    }
    if (characterIndex !== framed.length - 1) elements.push({ isBar: false, isWide: false });
  }

  return elements;
}
