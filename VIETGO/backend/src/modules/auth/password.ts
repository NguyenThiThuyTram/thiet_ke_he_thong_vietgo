import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const keyLength = 64;
const encodedHash = /^scrypt:([a-f0-9]{32}):([a-f0-9]{128})$/;

function deriveKey(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, keyLength, (error, key) => error ? reject(error) : resolve(key));
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const key = await deriveKey(password, salt);
  return ['scrypt', salt, key.toString('hex')].join(':');
}

export async function verifyPassword(password: string, stored?: string): Promise<boolean> {
  const match = encodedHash.exec(stored ?? '');
  const salt = match?.[1] ?? '0'.repeat(32);
  const expected = Buffer.from(match?.[2] ?? '0'.repeat(128), 'hex');
  const key = await deriveKey(password, salt);
  return timingSafeEqual(key, expected) && match !== null;
}
