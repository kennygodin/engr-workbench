import { describe, expect, it } from 'bun:test';
import { isInside } from './paths';

describe('isInside', () => {
  it('accepts the folder itself and anything under it', () => {
    expect(isInside('/data/repos', '/data/repos')).toBe(true);
    expect(isInside('/data/repos', '/data/repos/a__b')).toBe(true);
    expect(isInside('/data/repos', '/data/repos/a/../b')).toBe(true);
  });

  it('rejects siblings, parents and prefix lookalikes', () => {
    expect(isInside('/data/repos', '/data')).toBe(false);
    expect(isInside('/data/repos', '/data/worktrees/x')).toBe(false);
    expect(isInside('/data/repos', '/data/repos-old/x')).toBe(false);
    expect(isInside('/data/repos', '/data/repos/../worktrees')).toBe(false);
  });
});
