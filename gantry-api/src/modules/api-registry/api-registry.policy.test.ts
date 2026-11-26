import { describe, expect, test } from 'bun:test';
import {
  AUTH_TYPES,
  classifyEndpoint,
  isApiKind,
  normalizeProviderSlug,
  preservedEndpointFields,
  providerCatalogEntry,
  summarizeApiRegistry,
} from './api-registry.policy';

describe('endpoint classification', () => {
  test('keeps own routes internal', () => {
    expect(
      classifyEndpoint({
        path: '/api/v1/payments',
        description: 'List payments',
      }),
    ).toEqual({
      kind: 'internal',
      providerSlug: null,
      reason: 'Own route or internal service',
    });
    expect(classifyEndpoint({ path: '/health', description: null }).kind).toBe(
      'internal',
    );
  });

  test('detects a known third-party provider', () => {
    expect(
      classifyEndpoint({
        method: 'POST',
        path: '/payments/charge',
        description: 'Creates a Stripe charge for the order',
      }),
    ).toEqual({
      kind: 'third_party',
      providerSlug: 'stripe',
      reason: 'Mentions Stripe',
    });
  });

  test('detects explicit external calls and webhooks without a known provider', () => {
    expect(
      classifyEndpoint({
        path: '/webhooks/rates',
        description: 'Webhook from the exchange-rate provider',
      }).kind,
    ).toBe('third_party');
    expect(
      classifyEndpoint({
        path: '/catalog',
        description: 'GET https://api.example.com/v1/products',
      }).providerSlug,
    ).toBe(null);
    expect(
      classifyEndpoint({
        path: '/catalog',
        description: 'GET https://api.example.com/v1/products',
      }).kind,
    ).toBe('third_party');
  });

  test('defaults to internal when there is no external signal', () => {
    expect(
      classifyEndpoint({ path: '/settings', description: 'Update profile' }),
    ).toEqual({
      kind: 'internal',
      providerSlug: null,
      reason: 'No external API signal',
    });
  });
});

describe('provider helpers', () => {
  test('slugifies provider names and rejects blanks', () => {
    expect(normalizeProviderSlug('  Stripe Payments  ')).toBe(
      'stripe-payments',
    );
    expect(normalizeProviderSlug('!!!')).toBe(null);
  });

  test('looks up catalogue auth and docs for known providers', () => {
    expect(providerCatalogEntry('github')).toMatchObject({
      name: 'GitHub',
      auth: 'bearer',
    });
    expect(providerCatalogEntry('unknown')).toBe(null);
  });

  test('accepts only declared kinds and auth types', () => {
    expect(isApiKind('third_party')).toBe(true);
    expect(isApiKind('external')).toBe(false);
    expect(AUTH_TYPES).toContain('oauth2');
  });
});

describe('registry fields survive re-index', () => {
  test('keeps a human classification and provider link for the same slug', () => {
    expect(
      preservedEndpointFields({
        kind: 'third_party',
        providerId: 'provider-1',
        notes: 'Rotates every 90 days',
      }),
    ).toEqual({
      kind: 'third_party',
      providerId: 'provider-1',
      notes: 'Rotates every 90 days',
    });
  });

  test('new endpoints start internal and unlinked', () => {
    expect(preservedEndpointFields(undefined)).toEqual({
      kind: 'internal',
      providerId: null,
      notes: null,
    });
  });
});

describe('registry summary', () => {
  test('counts endpoints by kind and provider link', () => {
    expect(
      summarizeApiRegistry([
        { kind: 'internal', providerId: null },
        { kind: 'third_party', providerId: 'p1' },
        { kind: 'third_party', providerId: null },
        { kind: 'internal' },
      ]),
    ).toEqual({ total: 4, internal: 2, thirdParty: 2, linked: 1, unlinked: 3 });
  });

  test('handles an empty registry', () => {
    expect(summarizeApiRegistry([])).toEqual({
      total: 0,
      internal: 0,
      thirdParty: 0,
      linked: 0,
      unlinked: 0,
    });
  });
});
