import { describe, expect, it } from 'bun:test';
import { diffVersions, type ComparableVersion } from './version-diff';

const base: ComparableVersion = {
  version: 1,
  name: 'Auth',
  summary: 'Sign-in module',
  health: 'good',
  healthNote: null,
  paths: ['src/auth'],
  testFiles: ['src/auth.test.ts'],
  userStories: ['As a user I can sign in'],
  acceptanceCriteria: ['Redirects to the dashboard'],
  features: [{ name: 'Login', description: 'Email and password' }],
  endpoints: [{ method: 'POST', path: '/auth/login', description: 'Sign in' }],
};

describe('diffVersions', () => {
  it('returns no changes for identical snapshots', () => {
    const result = diffVersions(base, { ...base, version: 2 });
    expect(result.changeCount).toBe(0);
    expect(result.fields).toEqual({});
    expect(
      Object.values(result.lists).every(
        (list) => list.added.length === 0 && list.removed.length === 0,
      ),
    ).toBe(true);
  });

  it('detects added and removed stories and criteria', () => {
    const result = diffVersions(base, {
      ...base,
      version: 2,
      userStories: ['As a user I can sign out'],
      acceptanceCriteria: ['Redirects to the dashboard', 'Clears the session'],
    });
    expect(result.lists.userStories).toEqual({
      added: ['As a user I can sign out'],
      removed: ['As a user I can sign in'],
    });
    expect(result.lists.acceptanceCriteria).toEqual({
      added: ['Clears the session'],
      removed: [],
    });
    expect(result.changeCount).toBe(3);
  });

  it('compares JSON feature and endpoint snapshots by label', () => {
    const result = diffVersions(base, {
      ...base,
      version: 2,
      features: [
        { name: 'Login', description: 'Email and password' },
        { name: 'Signup', description: 'Email and password' },
      ],
      endpoints: [
        { method: 'POST', path: '/auth/login', description: 'Updated' },
      ],
    });
    expect(result.lists.features.added).toEqual([
      'Signup — Email and password',
    ]);
    expect(result.lists.endpoints).toEqual({
      added: ['POST /auth/login — Updated'],
      removed: ['POST /auth/login — Sign in'],
    });
  });

  it('reports changed scalar fields', () => {
    const result = diffVersions(base, {
      ...base,
      version: 2,
      summary: 'Sign-in and sign-out module',
      health: 'warning',
      healthNote: 'No tests',
    });
    expect(result.fields).toEqual({
      summary: {
        before: 'Sign-in module',
        after: 'Sign-in and sign-out module',
      },
      health: { before: 'good', after: 'warning' },
      healthNote: { before: '', after: 'No tests' },
    });
    expect(result.changeCount).toBe(3);
  });

  it('ignores duplicate entries and preserves order', () => {
    const result = diffVersions(
      { ...base, paths: ['a', 'b', 'a'] },
      { ...base, version: 2, paths: ['c', 'a'] },
    );
    expect(result.lists.paths).toEqual({ added: ['c'], removed: ['b'] });
  });
});
