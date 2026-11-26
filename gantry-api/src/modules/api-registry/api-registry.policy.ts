/**
 * Pure rules for the third-party API registry (P18).
 * No Nest/Prisma imports so the classification stays deterministic and testable.
 */

export const API_KINDS = ['internal', 'third_party'] as const;
export type ApiKind = (typeof API_KINDS)[number];

export const AUTH_TYPES = [
  'none',
  'api_key',
  'oauth2',
  'bearer',
  'basic',
  'mtls',
] as const;
export type AuthType = (typeof AUTH_TYPES)[number];

export type KnownProvider = {
  slug: string;
  name: string;
  pattern: RegExp;
  auth: AuthType;
  docsUrl: string;
};

/** Small, explicit catalogue: never guess a provider that is not listed here. */
export const KNOWN_PROVIDERS: readonly KnownProvider[] = [
  {
    slug: 'stripe',
    name: 'Stripe',
    pattern: /\bstripe\b/i,
    auth: 'api_key',
    docsUrl: 'https://docs.stripe.com/api',
  },
  {
    slug: 'github',
    name: 'GitHub',
    pattern: /\bgithub\b/i,
    auth: 'bearer',
    docsUrl: 'https://docs.github.com/en/rest',
  },
  {
    slug: 'openai',
    name: 'OpenAI',
    pattern: /\bopenai\b/i,
    auth: 'bearer',
    docsUrl: 'https://platform.openai.com/docs/api-reference',
  },
  {
    slug: 'google',
    name: 'Google',
    pattern: /\bgoogle\b|\bgcp\b/i,
    auth: 'oauth2',
    docsUrl: 'https://developers.google.com/apis-explorer',
  },
  {
    slug: 'paypal',
    name: 'PayPal',
    pattern: /\bpaypal\b/i,
    auth: 'oauth2',
    docsUrl: 'https://developer.paypal.com/docs/api/overview/',
  },
  {
    slug: 'twilio',
    name: 'Twilio',
    pattern: /\btwilio\b/i,
    auth: 'basic',
    docsUrl: 'https://www.twilio.com/docs/usage/api',
  },
  {
    slug: 'slack',
    name: 'Slack',
    pattern: /\bslack\b/i,
    auth: 'bearer',
    docsUrl: 'https://api.slack.com/apis',
  },
  {
    slug: 'aws',
    name: 'AWS',
    pattern: /\baws\b|\bs3\b|\bdynamodb\b/i,
    auth: 'api_key',
    docsUrl: 'https://docs.aws.amazon.com/',
  },
  {
    slug: 'firebase',
    name: 'Firebase',
    pattern: /\bfirebase\b|\bfirestore\b/i,
    auth: 'bearer',
    docsUrl: 'https://firebase.google.com/docs/reference/rest',
  },
  {
    slug: 'plaid',
    name: 'Plaid',
    pattern: /\bplaid\b/i,
    auth: 'api_key',
    docsUrl: 'https://plaid.com/docs/api/',
  },
];

export type ClassifiableEndpoint = {
  method?: string | null;
  path: string;
  description?: string | null;
};

export type Classification = {
  kind: ApiKind;
  providerSlug: string | null;
  reason: string;
};

const EXTERNAL_MARKERS =
  /\b(third[- ]party|external api|external service|upstream|webhook from|incoming webhook|consumes|calls an? .+ api)\b/i;
const INTERNAL_PATH = /^\/?(api\/|internal\/|health|graphql|admin\/|metrics)/i;
const INTERNAL_MARKERS =
  /\b(internal service|local module|own api|internal api)\b/i;
const EXTERNAL_URL = /(https?:\/\/|www\.)[^\s)]+/i;
const HOST_IN_TEXT = /\b[a-z0-9-]+(?:\.[a-z0-9-]+)+\.[a-z]{2,}\b/i;

export function isApiKind(value: unknown): value is ApiKind {
  return API_KINDS.includes(value as ApiKind);
}

export function normalizeProviderSlug(
  name: string | null | undefined,
): string | null {
  const slug = (name ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || null;
}

export function providerCatalogEntry(slug: string | null | undefined) {
  if (!slug) return null;
  return KNOWN_PROVIDERS.find((provider) => provider.slug === slug) ?? null;
}

/**
 * Classify from the endpoint's own text only. A known provider or an explicit
 * external marker wins; an internal route marker keeps the endpoint internal.
 * Everything else stays internal with a "no external signal" reason.
 */
export function classifyEndpoint(
  endpoint: ClassifiableEndpoint,
): Classification {
  const text = `${endpoint.path ?? ''} ${endpoint.description ?? ''}`;
  const provider = KNOWN_PROVIDERS.find((entry) => entry.pattern.test(text));
  if (provider) {
    return {
      kind: 'third_party',
      providerSlug: provider.slug,
      reason: `Mentions ${provider.name}`,
    };
  }
  if (
    EXTERNAL_MARKERS.test(text) ||
    EXTERNAL_URL.test(text) ||
    HOST_IN_TEXT.test(text)
  ) {
    return {
      kind: 'third_party',
      providerSlug: null,
      reason: 'Describes an external API or webhook',
    };
  }
  const path = (endpoint.path ?? '').trim();
  if (INTERNAL_PATH.test(path) || INTERNAL_MARKERS.test(text)) {
    return {
      kind: 'internal',
      providerSlug: null,
      reason: 'Own route or internal service',
    };
  }
  return {
    kind: 'internal',
    providerSlug: null,
    reason: 'No external API signal',
  };
}

export type EndpointRegistryFields = {
  kind: string;
  providerId: string | null;
  notes: string | null;
};

/**
 * Re-indexing replaces route descriptions but must not throw away a person's
 * classification, provider link or notes (P18). Only the same route signature
 * (slug = method + path) is treated as the same endpoint.
 */
export function preservedEndpointFields(
  existing: EndpointRegistryFields | undefined,
): EndpointRegistryFields {
  if (!existing) return { kind: 'internal', providerId: null, notes: null };
  return {
    kind: existing.kind,
    providerId: existing.providerId,
    notes: existing.notes,
  };
}

export type RegistrySummary = {
  total: number;
  internal: number;
  thirdParty: number;
  linked: number;
  unlinked: number;
};

export function summarizeApiRegistry(
  endpoints: readonly { kind: string; providerId?: string | null }[],
): RegistrySummary {
  let internal = 0;
  let thirdParty = 0;
  let linked = 0;
  for (const endpoint of endpoints) {
    if (endpoint.kind === 'third_party') thirdParty++;
    else internal++;
    if (endpoint.providerId) linked++;
  }
  return {
    total: endpoints.length,
    internal,
    thirdParty,
    linked,
    unlinked: endpoints.length - linked,
  };
}
