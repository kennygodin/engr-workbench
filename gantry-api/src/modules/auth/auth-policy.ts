/**
 * Pure request policy for P19. The web client no longer decides who the actor is:
 * session-owned identity fields are rewritten from the signed-in session before pipes
 * run, and roles are checked here so the rule is testable without Nest or a database.
 */

import {
  approvalSettings,
  HUMAN_ROLES,
  normalizeRole,
  type HumanRole,
} from '../identity/approval-policy';

export const SESSION_COOKIE = 'gantry_session';
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export type SessionIdentity = { id: string; name: string; role: HumanRole };
export type BootstrapUser = {
  name: string;
  password: string;
  role: HumanRole;
};

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const RUN_APPROVAL = /^\/runs\/[^/]+\/(plan|change)\/approve$/;
const ROLLBACK = /^\/repos\/[^/]+\/deployments\/[^/]+\/rollback$/;
const ROLLOUT_POLICY = /^\/repos\/[^/]+\/rollout\/policy$/;
const MERGE = /^\/runs\/[^/]+\/merge$/;
/**
 * Only inject `actor` where the DTO accepts it: ValidationPipe runs with
 * forbidNonWhitelisted, so adding the field to other bodies would turn valid
 * requests into 400s. A caller-supplied actor is still overwritten everywhere.
 */
const ACTOR_BODY_PATTERNS: Record<string, RegExp[]> = {
  PATCH: [
    /^\/modules\/[^/]+$/,
    /^\/(?:stories|criteria|features|endpoints|test-cases)\/[^/]+$/,
    /^\/(?:requirements|documents)\/[^/]+$/,
    /^\/api-registry\/(?:providers|endpoints)\/[^/]+$/,
    /^\/repos\/[^/]+\/security\/findings\/[^/]+\/ignore$/,
  ],
  POST: [
    /^\/modules\/[^/]+\/(?:stories|criteria)$/,
    /^\/test-cases$/,
    /^\/test-cases\/[^/]+\/results$/,
    /^\/repos\/[^/]+\/(?:requirements|documents)(?:\/generate)?$/,
    /^\/repos\/[^/]+\/api-registry\/(?:suggestions\/apply|providers)$/,
    /^\/repos\/[^/]+\/alerts\/[^/]+\/resolve$/,
    /^\/repos\/[^/]+\/tests\/(?:run|[^/]+\/baseline)$/,
    /^\/repos\/[^/]+\/autonomy\/recommendations\/[^/]+\/(?:accept|dismiss|fix)$/,
  ],
};

/** Routes whose query DTO accepts `actor` (mostly delete/rebuild endpoints). */
const ACTOR_QUERY_PATTERNS: Record<string, RegExp[]> = {
  DELETE: [
    /^\/(?:stories|criteria|test-cases|requirements|documents)\/[^/]+$/,
    /^\/api-registry\/providers\/[^/]+$/,
  ],
  POST: [/^\/(?:modules|features)\/[^/]+\/rebuild$/],
};

function matchesAny(patterns: RegExp[] | undefined, route: string): boolean {
  return patterns?.some((pattern) => pattern.test(route)) ?? false;
}

/** Strips the global prefix so the rules read like the controller routes. */
export function routeOf(path: string): string {
  return path.replace(/^\/api\/v1/, '') || '/';
}

export function isPublicRoute(method: string, path: string): boolean {
  const route = routeOf(path);
  if (method === 'GET') {
    return (
      route === '/health' ||
      route === '/auth/config' ||
      /^\/public\/share\/[^/]+$/.test(route) ||
      path === '/api/docs' ||
      path.startsWith('/api/docs/') ||
      path === '/api-json'
    );
  }
  return method === 'POST' && route === '/auth/login';
}

export type RouteDecision = { allowed: boolean; message?: string };

/** Checker accounts are read-only apart from approvals; admin-only gates stay explicit. */
export function authorizeRoute(input: {
  method: string;
  path: string;
  role: HumanRole;
  /** Off by default: every signed-in person may act; only user management needs an admin. */
  requireFourEyes?: boolean;
}): RouteDecision {
  const method = input.method.toUpperCase();
  const route = routeOf(input.path);
  const userAdminRoute = /^\/auth\/users(?:\/|$)/.test(route);
  if (userAdminRoute && input.role !== 'admin') {
    return {
      allowed: false,
      message: 'User management requires an admin account.',
    };
  }
  // Deleting a repository removes its data for everyone, so it needs an admin in every mode.
  if (
    method === 'DELETE' &&
    /^\/repos\/[^/]+$/.test(route) &&
    input.role !== 'admin'
  ) {
    return {
      allowed: false,
      message: 'Deleting a repository requires an admin account.',
    };
  }
  if (READ_METHODS.has(method)) return { allowed: true };
  if (!(input.requireFourEyes ?? approvalSettings.requireFourEyes)) {
    return { allowed: true };
  }

  if (input.role === 'checker') {
    return RUN_APPROVAL.test(route)
      ? { allowed: true }
      : {
          allowed: false,
          message: 'Checker accounts are read-only except for approvals.',
        };
  }

  const adminOnly =
    ROLLBACK.test(route) ||
    ROLLOUT_POLICY.test(route) ||
    MERGE.test(route) ||
    userAdminRoute;
  if (adminOnly && input.role !== 'admin') {
    return {
      allowed: false,
      message: 'This action requires an admin account.',
    };
  }
  return { allowed: true };
}

/** The audited override is a demo-only escape hatch, never a production permission. */
export function checkOverrideAllowed(input: {
  override?: unknown;
  demoMode: boolean;
  requireFourEyes?: boolean;
}): RouteDecision {
  // Without four-eyes there is nothing to override.
  if (!(input.requireFourEyes ?? approvalSettings.requireFourEyes))
    return { allowed: true };
  if (input.override !== true || input.demoMode) return { allowed: true };
  return {
    allowed: false,
    message:
      'Four-eyes overrides are disabled. Set AUTH_DEMO_MODE=true to enable the audited demo override.',
  };
}

/** Which body fields must come from the session instead of the caller. */
export function identityFieldsFor(method: string, path: string): string[] {
  const verb = method.toUpperCase();
  const route = routeOf(path);
  if (!['POST', 'PATCH', 'PUT', 'DELETE'].includes(verb)) return [];

  const fields: string[] = [];
  if (
    verb === 'POST' &&
    (route === '/runs' || route === '/runs/function-update')
  ) {
    fields.push('requestedBy');
  }
  if (verb === 'POST' && RUN_APPROVAL.test(route)) fields.push('approvedBy');
  if (verb === 'PATCH' && /^\/runs\/[^/]+\/(plan|diff)$/.test(route)) {
    fields.push('actor');
  }
  if (verb === 'PATCH' && ROLLOUT_POLICY.test(route)) {
    fields.push('actor', 'approvedBy');
  }
  if (verb === 'POST' && ROLLBACK.test(route)) {
    fields.push('actor', 'approvedBy');
  }
  if (verb === 'POST' && /^\/repos\/[^/]+\/deploy$/.test(route)) {
    fields.push('actor');
  }
  if (matchesAny(ACTOR_BODY_PATTERNS[verb], route)) fields.push('actor');
  return [...new Set(fields)];
}

export function identityValue(
  field: string,
  path: string,
  identity: SessionIdentity,
): string {
  // Run approvals connect a User by uuid; deployment/rollout history stores names.
  if (field === 'approvedBy' && RUN_APPROVAL.test(routeOf(path))) {
    return identity.id;
  }
  return identity.name;
}

/** Rewrites session-owned fields on the request before validation reaches the handler. */
export function applyIdentity(
  method: string,
  path: string,
  body: Record<string, unknown> | undefined,
  query: Record<string, unknown> | undefined,
  identity: SessionIdentity,
): void {
  const verb = method.toUpperCase();
  if (body) {
    for (const field of identityFieldsFor(method, path)) {
      body[field] = identityValue(field, path, identity);
    }
    // Never trust a caller-supplied actor, even on a route outside the inject list.
    if (Object.prototype.hasOwnProperty.call(body, 'actor')) {
      body.actor = identity.name;
    }
  }
  if (query) {
    const route = routeOf(path);
    if (
      matchesAny(ACTOR_QUERY_PATTERNS[verb], route) ||
      Object.prototype.hasOwnProperty.call(query, 'actor')
    ) {
      query.actor = identity.name;
    }
  }
}

export function parseCookieHeader(header?: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const part of (header ?? '').split(';')) {
    const separator = part.indexOf('=');
    if (separator < 1) continue;
    const key = part.slice(0, separator).trim();
    const raw = part.slice(separator + 1).trim();
    try {
      result[key] = decodeURIComponent(raw);
    } catch {
      result[key] = raw;
    }
  }
  return result;
}

/** Bootstrap accounts come from the environment; no credentials live in the repo. */
export function parseBootstrapUsers(raw?: string | null): BootstrapUser[] {
  if (!raw?.trim()) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('AUTH_BOOTSTRAP_USERS must be a JSON array');
  }
  if (!Array.isArray(parsed)) {
    throw new Error('AUTH_BOOTSTRAP_USERS must be a JSON array');
  }
  return parsed.map((entry: unknown, index: number) => {
    const value = entry as Record<string, unknown> | null;
    const name = typeof value?.name === 'string' ? value.name.trim() : '';
    const password = typeof value?.password === 'string' ? value.password : '';
    const role = normalizeRole(value?.role as string | undefined);
    if (!name || password.length < 8 || !HUMAN_ROLES.includes(role)) {
      throw new Error(
        `AUTH_BOOTSTRAP_USERS[${index}] needs a name, a password of at least 8 characters and a valid role`,
      );
    }
    return { name, password, role };
  });
}
