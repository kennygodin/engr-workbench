import { describe, expect, test } from 'bun:test';
import { tree } from './repo-overview';

describe('tree', () => {
  test('collapses files into directories with counts', () => {
    const out = tree([
      'package.json',
      'src/a.ts',
      'src/auth/login.ts',
      'src/auth/token.ts',
      'src/kyc/check.ts',
    ]);
    expect(out).toContain('src/ (4)');
    expect(out).toContain('  auth/ (2)');
    expect(out).toContain('Root files: package.json');
  });
});
