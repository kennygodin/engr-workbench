import { describe, expect, it } from 'bun:test';
import { resumesAtPr } from './resume-policy';

const base = {
  changeApprovedAt: new Date(),
  branch: 'gantry/abc',
  worktreePath: '/tmp/wt',
  verifyPassed: true as boolean | null,
};

describe('resumesAtPr', () => {
  it('resumes at the PR step after an approved change', () => {
    expect(resumesAtPr(base)).toBe(true);
    expect(resumesAtPr({ ...base, verifyPassed: null })).toBe(true);
  });

  it('starts over when the change was never approved or the branch is gone', () => {
    expect(resumesAtPr({ ...base, changeApprovedAt: null })).toBe(false);
    expect(resumesAtPr({ ...base, worktreePath: null })).toBe(false);
    expect(resumesAtPr({ ...base, branch: null })).toBe(false);
  });

  it('starts over when verification failed', () => {
    expect(resumesAtPr({ ...base, verifyPassed: false })).toBe(false);
  });
});
