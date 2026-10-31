import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const derivedKey = (await scrypt(password, salt, 64)) as Buffer;
  return `scrypt$${salt}$${derivedKey.toString('hex')}`;
}

export async function verifyPassword(password: string, encoded: unknown): Promise<boolean> {
  if (typeof encoded !== 'string') return false;
  const [algorithm, salt, keyHex] = encoded.split('$');
  if (
    algorithm !== 'scrypt' ||
    !/^[a-f\d]{32}$/i.test(salt ?? '') ||
    !/^(?:[a-f\d]{2}){64}$/i.test(keyHex ?? '')
  ) {
    return false;
  }

  const expected = Buffer.from(keyHex, 'hex');
  const actual = (await scrypt(password, salt, expected.length)) as Buffer;
  return timingSafeEqual(actual, expected);
}
