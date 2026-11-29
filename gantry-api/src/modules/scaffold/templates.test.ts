import { describe, expect, it } from 'bun:test';
import { getTemplate, packageName, PROJECT_TYPES } from './templates';

describe('scaffold templates', () => {
  it('makes npm-safe package names', () => {
    expect(packageName('Waya-Bank/KYC Service!')).toBe('kyc-service');
    expect(packageName('local/___')).toBe('app');
  });

  for (const type of PROJECT_TYPES) {
    it(`${type} has install, build and test commands and valid JSON files`, () => {
      const template = getTemplate(type, 'acme/demo', 'A demo');
      expect(template.installCommand).toBeTruthy();
      expect(template.buildCommand).toBeTruthy();
      expect(template.testCommand).toBeTruthy();
      expect(template.files['README.md']).toContain('A demo');
      for (const [path, content] of Object.entries(template.files)) {
        if (path.endsWith('.json'))
          expect(() => JSON.parse(content)).not.toThrow();
      }
      const pkg = JSON.parse(template.files['package.json']) as {
        name: string;
        scripts: Record<string, string>;
      };
      expect(pkg.name).toBe('demo');
      expect(pkg.scripts.build).toBeTruthy();
      expect(pkg.scripts.test).toBeTruthy();
    });
  }
});
