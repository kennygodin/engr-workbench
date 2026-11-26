import { describe, expect, it } from 'bun:test';
import { hashPassword, hashToken, newToken, verifyPassword } from './password';

describe('password hashing', () => {
  it('verifies the correct password and rejects the wrong one', () => {
    const encoded = hashPassword('correct horse battery staple');
    expect(verifyPassword('correct horse battery staple', encoded)).toBe(true);
    expect(verifyPassword('wrong password', encoded)).toBe(false);
  });

  it('uses a fresh salt for equal passwords', () => {
    expect(hashPassword('same password')).not.toBe(
      hashPassword('same password'),
    );
  });

  it('rejects malformed stored hashes', () => {
    expect(verifyPassword('anything', 'plaintext')).toBe(false);
    expect(verifyPassword('anything', 'scrypt$salt$zz')).toBe(false);
  });

  it('hashes session tokens deterministically and generates distinct tokens', () => {
    const token = newToken();
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).not.toBe(hashToken(newToken()));
    expect(token).not.toContain('+');
    expect(token).not.toContain('/');
  });
});
