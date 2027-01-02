import { describe, expect, it } from 'vitest';
import { hashPassword, PASSWORD_HASH_ITERATIONS, verifyPassword } from './password';

describe('Cloudflare Worker password hashing', () => {
  it('stores a versioned PBKDF2 hash at the supported iteration ceiling', async () => {
    const password = 'BALIS-local-test-password';
    const stored = await hashPassword(password);
    const [scheme, iterations] = stored.split('$');

    expect(scheme).toBe('pbkdf2-sha256');
    expect(Number(iterations)).toBe(PASSWORD_HASH_ITERATIONS);
    expect(await verifyPassword(password, stored)).toBe(true);
  });

  it('rejects an incorrect password', async () => {
    const stored = await hashPassword('BALIS-local-test-password');
    expect(await verifyPassword('wrong-password', stored)).toBe(false);
  });

  it('rejects unsupported, malformed and legacy hashes without throwing', async () => {
    const stored = await hashPassword('BALIS-local-test-password');
    expect(await verifyPassword('anything', stored.replace('$100000$', '$120000$'))).toBe(false);
    expect(await verifyPassword('anything', 'legacy-salt.legacy-hash')).toBe(false);
    expect(await verifyPassword('anything', 'not-a-valid-hash')).toBe(false);
  });
});
