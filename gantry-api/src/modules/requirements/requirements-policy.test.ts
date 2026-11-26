import { describe, expect, it } from 'bun:test';
import {
  collectStories,
  documentKind,
  formatKey,
  mergeGeneratedRequirements,
  nextKeys,
  normalizeKey,
  renderRequirementsMarkdown,
  resolveStoryLink,
  type ExistingRequirement,
} from './requirements-policy';

const existing = (
  values: Partial<ExistingRequirement> = {},
): ExistingRequirement => ({
  id: 'row-1',
  key: 'REQ-001',
  title: 'Existing title',
  body: 'Existing detail',
  story: null,
  acceptanceCriteria: ['Existing criterion'],
  status: 'approved',
  source: 'generated',
  actor: 'checker',
  ...values,
});

describe('requirement keys', () => {
  it('normalizes keys to uppercase slug fragments', () => {
    expect(normalizeKey('  pay outs! v2 ')).toBe('PAY-OUTS-V2');
    expect(normalizeKey('---')).toBeNull();
    expect(normalizeKey(null)).toBeNull();
  });

  it('pads generated keys to three digits', () => {
    expect(formatKey('req', 7)).toBe('REQ-007');
    expect(formatKey('', 0)).toBe('REQ-001');
  });

  it('skips keys already used, including manual ones', () => {
    expect(nextKeys(['REQ-001', 'REQ-003'], 3)).toEqual([
      'REQ-002',
      'REQ-004',
      'REQ-005',
    ]);
  });
});

describe('story links', () => {
  it('links an exact indexed story and preserves its text', () => {
    const stories = ['As a user, I can pay out'];
    expect(resolveStoryLink(' as a user, I can pay out ', stories)).toEqual({
      story: 'As a user, I can pay out',
      linked: true,
    });
    expect(resolveStoryLink('As a user, I can pay out', stories)).toEqual({
      story: 'As a user, I can pay out',
      linked: true,
    });
  });

  it('keeps new free-text stories but marks them unlinked', () => {
    expect(resolveStoryLink('As an admin, I can refund', [])).toEqual({
      story: 'As an admin, I can refund',
      linked: false,
    });
    expect(resolveStoryLink('  ', [])).toEqual({ story: null, linked: false });
  });

  it('collects stories from the module and its features', () => {
    expect(
      collectStories({
        userStories: ['As a user, I can log in'],
        features: [
          { userStories: ['As a user, I can pay out'] },
          { userStories: 'not an array' },
          null,
        ],
      }),
    ).toEqual(['As a user, I can log in', 'As a user, I can pay out']);
  });
});

describe('generated requirement merge', () => {
  it('updates a matching key without losing human decisions', () => {
    const [seed] = mergeGeneratedRequirements(
      [existing()],
      [
        {
          key: 'req-001',
          title: 'Better title',
          body: 'Better detail',
          acceptanceCriteria: ['New criterion'],
        },
      ],
    );
    expect(seed).toEqual({
      id: 'row-1',
      key: 'REQ-001',
      title: 'Better title',
      body: 'Better detail',
      story: null,
      acceptanceCriteria: ['New criterion'],
      status: 'approved',
      source: 'generated',
      actor: 'checker',
    });
  });

  it('allocates fresh keys for duplicate and missing generated keys', () => {
    const seeds = mergeGeneratedRequirements(
      [existing()],
      [
        { key: 'REQ-001', title: 'Duplicate', body: '' },
        { title: 'No key', body: 'Detail' },
        { key: '!!', title: 'Bad key', body: '' },
      ],
      'REQ',
    );
    expect(seeds.map((seed) => seed.key)).toEqual([
      'REQ-001',
      'REQ-002',
      'REQ-003',
    ]);
    expect(seeds.every((seed) => seed.source === 'generated')).toBe(true);
  });

  it('keeps existing criteria when the generator omits them', () => {
    const [seed] = mergeGeneratedRequirements(
      [existing()],
      [{ key: 'REQ-001', title: 'Title', body: 'Body' }],
    );
    expect(seed.acceptanceCriteria).toEqual(['Existing criterion']);
  });
});

describe('documentation helpers', () => {
  it('normalizes unknown document kinds', () => {
    expect(documentKind(' User Guide ')).toBe('user_guide');
    expect(documentKind('something new')).toBe('requirements');
  });

  it('renders a readable markdown snapshot', () => {
    const markdown = renderRequirementsMarkdown({
      repoFullName: 'acme/bank',
      moduleName: 'Payouts',
      requirements: [
        {
          key: 'REQ-001',
          title: 'Retry payouts',
          body: 'Retry failed payouts twice.',
          story: 'As a user, I can pay out',
          acceptanceCriteria: ['Retries are capped'],
        },
      ],
    });
    expect(markdown).toContain('# Requirements — acme/bank — Payouts');
    expect(markdown).toContain('## REQ-001 — Retry payouts');
    expect(markdown).toContain('**User story:** As a user, I can pay out');
    expect(markdown).toContain('- Retries are capped');
  });
});
