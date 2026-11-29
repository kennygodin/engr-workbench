import { describe, expect, it } from 'bun:test';
import { shortTitle } from './titles';

describe('shortTitle', () => {
  it('keeps a short first line as is', () => {
    expect(shortTitle('Add a health endpoint\nmore detail')).toBe(
      'Add a health endpoint',
    );
  });

  it('cuts at a word boundary, never mid-word', () => {
    const title = shortTitle(
      "Add a GET /health endpoint that returns {status: 'ok'} with a unit test, following the conventions",
      70,
    );
    expect(title.length).toBeLessThanOrEqual(70);
    expect(title.endsWith('…')).toBe(true);
    expect(title).toBe(
      "Add a GET /health endpoint that returns {status: 'ok'} with a unit…",
    );
  });

  it('falls back to a hard cut for one long token', () => {
    expect(shortTitle('x'.repeat(100), 20)).toBe(`${'x'.repeat(19)}…`);
  });

  it('defaults when there is no prompt', () => {
    expect(shortTitle(null)).toBe('change');
  });
});
