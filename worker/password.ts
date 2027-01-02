export const PASSWORD_HASH_ITERATIONS = 100_000;
const SCHEME = 'pbkdf2-sha256';

const encodeHex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
const decodeHex = (value: string) =>
  new Uint8Array(value.match(/.{1,2}/g)?.map((part) => Number.parseInt(part, 16)) || []);

export async function hashPassword(password: string) {
  const salt = encodeHex(crypto.getRandomValues(new Uint8Array(16)));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: decodeHex(salt), iterations: PASSWORD_HASH_ITERATIONS },
    key,
    256,
  );
  return `${SCHEME}$${PASSWORD_HASH_ITERATIONS}$${salt}$${encodeHex(new Uint8Array(bits))}`;
}

export async function verifyPassword(password: string, stored: string) {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== SCHEME) return false;
  const iterations = Number(parts[1]);
  const salt = parts[2];
  const expected = parts[3];
  if (
    !Number.isInteger(iterations) ||
    iterations !== PASSWORD_HASH_ITERATIONS ||
    !/^[0-9a-f]{32}$/i.test(salt) ||
    !/^[0-9a-f]{64}$/i.test(expected)
  ) return false;

  try {
    const key = await crypto.subtle.importKey(
      'raw',
      new TextEncoder().encode(password),
      'PBKDF2',
      false,
      ['deriveBits'],
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: decodeHex(salt), iterations },
      key,
      256,
    );
    const actual = encodeHex(new Uint8Array(bits));
    if (actual.length !== expected.length) return false;
    let mismatch = 0;
    for (let index = 0; index < actual.length; index += 1) {
      mismatch |= actual.charCodeAt(index) ^ expected.charCodeAt(index);
    }
    return mismatch === 0;
  } catch {
    return false;
  }
}
