import { describe, expect, it } from 'bun:test';
import { ghCreateHint, ghFailureReason } from './github-errors';

describe('ghFailureReason', () => {
  it('keeps what GitHub said and drops the command wrapper', () => {
    const error = new Error(
      'gh repo create owner/car-race --private failed (1): GraphQL: kennygodin does not have the correct permissions to execute `CreateRepository` (createRepository)',
    );
    expect(ghFailureReason(error)).toBe(
      'kennygodin does not have the correct permissions to execute `CreateRepository` (createRepository)',
    );
  });

  it('handles plain errors and empty text', () => {
    expect(ghFailureReason('boom')).toBe('boom');
    expect(ghFailureReason(new Error(''))).toBe('unknown error');
  });
});

describe('ghCreateHint', () => {
  it('points at the owner when GitHub refuses on permissions', () => {
    expect(
      ghCreateHint('owner/car-race', 'x does not have the correct permissions'),
    ).toContain('"owner"');
  });

  it('gives no hint for a bare name or another error', () => {
    expect(
      ghCreateHint('car-race', 'does not have the correct permissions'),
    ).toBe('');
    expect(ghCreateHint('a/b', 'name already exists on this account')).toBe('');
  });
});
