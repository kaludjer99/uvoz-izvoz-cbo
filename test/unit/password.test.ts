import { describe, expect, it } from 'vitest';
import { checkPassword, DUMMY_HASH, hashPassword, verifyPassword } from '../../src/auth/password';

describe('lozinke (PBKDF2)', () => {
  it('hes se proverava ispravnom lozinkom, a ne pogresnom', async () => {
    const h = await hashPassword('tacna lozinka 123');
    expect(h).toMatch(/^pbkdf2\$100000\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/);
    expect(h).not.toContain('tacna');
    expect(await verifyPassword('tacna lozinka 123', h)).toBe(true);
    expect(await verifyPassword('tacna lozinka 124', h)).toBe(false);
  });

  it('isti unos daje razlicit hes (posebna so)', async () => {
    expect(await hashPassword('ista lozinka')).not.toBe(await hashPassword('ista lozinka'));
  });

  it('neispravan ili lazni hes nikad ne prolazi', async () => {
    expect(await verifyPassword('bilo sta', '')).toBe(false);
    expect(await verifyPassword('bilo sta', 'md5$abc')).toBe(false);
    expect(await verifyPassword('bilo sta', 'pbkdf2$999999999$AA==$AA==')).toBe(false);
    expect(await verifyPassword('', DUMMY_HASH)).toBe(false);
  });

  it('pravila za lozinku', () => {
    expect(checkPassword('kratka')).toMatch(/bar 10/);
    expect(checkPassword('x'.repeat(201))).toMatch(/predugačka/);
    expect(checkPassword('dovoljno duga')).toBe('');
  });
});
