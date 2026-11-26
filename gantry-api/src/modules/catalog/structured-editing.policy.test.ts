import { describe, expect, test } from 'bun:test';
import {
  canEditDiff,
  canEditPlan,
  mergeCatalogTexts,
  normalizeCatalogText,
  validateDiffPatch,
} from './structured-editing.policy';

describe('catalog text normalization', () => {
  test('trims, collapses whitespace and drops blank rows', () => {
    expect(normalizeCatalogText('  As a user,  I can pay out  ')).toBe(
      'As a user, I can pay out',
    );
    expect(normalizeCatalogText('   ')).toBeNull();
  });

  test('rejects rows longer than the editor limit', () => {
    expect(normalizeCatalogText('x'.repeat(2001))).toBeNull();
  });
});

describe('manual and indexed catalog rows', () => {
  test('keeps manual text when an indexed row was edited', () => {
    expect(
      mergeCatalogTexts(
        ['As a user I can sign in'],
        ['As a checker I can approve'],
      ),
    ).toEqual(['As a checker I can approve', 'As a user I can sign in']);
  });

  test('de-duplicates and ignores blank rows without losing order', () => {
    expect(
      mergeCatalogTexts(
        ['One', 'Two', 'One', '  ', 'Three'],
        ['Two', 'Manual'],
      ),
    ).toEqual(['Two', 'Manual', 'One', 'Three']);
  });
});

describe('inline edit gates', () => {
  test('only allows plan edits while a plan awaits approval', () => {
    expect(canEditPlan('awaiting_plan_approval')).toBe(true);
    expect(canEditPlan('awaiting_change_approval')).toBe(false);
    expect(canEditPlan('making')).toBe(false);
  });

  test('only allows diff edits while a change awaits approval', () => {
    expect(canEditDiff('awaiting_change_approval')).toBe(true);
    expect(canEditDiff('awaiting_plan_approval')).toBe(false);
    expect(canEditDiff('pr_opened')).toBe(false);
  });
});

describe('diff patch validation', () => {
  const patch = [
    'diff --git a/src/a.ts b/src/a.ts',
    '--- a/src/a.ts',
    '+++ b/src/a.ts',
    '@@ -1,2 +1,2 @@',
    '-const a = 1;',
    '+const a = 2;',
  ].join('\n');

  test('accepts a unified patch', () => {
    expect(validateDiffPatch(patch)).toEqual({ ok: true });
  });

  test('rejects empty, header-less and oversized patches', () => {
    expect(validateDiffPatch('  ').ok).toBe(false);
    expect(validateDiffPatch('just some notes').ok).toBe(false);
    expect(validateDiffPatch('--- a\n+++ b\n@@ -1 +1 @@')).toEqual({
      ok: true,
    });
    expect(
      validateDiffPatch(`--- a\n+++ b\n@@ -1 +1 @@\n${'x'.repeat(120_001)}`).ok,
    ).toBe(false);
  });
});
