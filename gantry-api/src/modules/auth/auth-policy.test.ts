import { describe, expect, it } from 'bun:test';
import {
  applyIdentity,
  authorizeRoute,
  checkOverrideAllowed,
  isPublicRoute,
  parseBootstrapUsers,
  parseCookieHeader,
  routeOf,
  type SessionIdentity,
} from './auth-policy';
import { authorizeRoute as authorize } from './auth-policy';
import { withFourEyes } from '../identity/four-eyes.test-util';

withFourEyes();

const maker: SessionIdentity = { id: 'maker-id', name: 'maker', role: 'maker' };
const checker: SessionIdentity = {
  id: 'checker-id',
  name: 'checker',
  role: 'checker',
};
const admin: SessionIdentity = { id: 'admin-id', name: 'admin', role: 'admin' };

describe('public routes', () => {
  it('keeps login, health, config and share links public', () => {
    expect(isPublicRoute('POST', '/api/v1/auth/login')).toBe(true);
    expect(isPublicRoute('GET', '/api/v1/auth/config')).toBe(true);
    expect(isPublicRoute('GET', '/api/v1/health')).toBe(true);
    expect(isPublicRoute('GET', '/api/v1/public/share/token')).toBe(true);
    expect(isPublicRoute('GET', '/api/docs')).toBe(true);
  });

  it('requires a session for everything else', () => {
    expect(isPublicRoute('GET', '/api/v1/repos')).toBe(false);
    expect(isPublicRoute('POST', '/api/v1/auth/logout')).toBe(false);
    expect(routeOf('/api/v1/runs')).toBe('/runs');
  });
});

describe('route authorization', () => {
  it('lets every role read', () => {
    for (const role of [maker, checker, admin]) {
      expect(
        authorizeRoute({
          method: 'GET',
          path: '/api/v1/repos',
          role: role.role,
        }).allowed,
      ).toBe(true);
    }
  });

  it('keeps checkers read-only apart from approvals', () => {
    expect(
      authorizeRoute({
        method: 'POST',
        path: '/api/v1/runs/1/plan/approve',
        role: 'checker',
      }).allowed,
    ).toBe(true);
    expect(
      authorizeRoute({
        method: 'POST',
        path: '/api/v1/runs',
        role: 'checker',
      }).allowed,
    ).toBe(false);
    expect(
      authorizeRoute({
        method: 'PATCH',
        path: '/api/v1/modules/1',
        role: 'checker',
      }).allowed,
    ).toBe(false);
  });

  it('gates admin actions', () => {
    const rollback = '/api/v1/repos/1/deployments/2/rollback';
    expect(
      authorizeRoute({ method: 'POST', path: rollback, role: 'maker' }).allowed,
    ).toBe(false);
    expect(
      authorizeRoute({ method: 'POST', path: rollback, role: 'admin' }).allowed,
    ).toBe(true);
    expect(
      authorizeRoute({
        method: 'PATCH',
        path: '/api/v1/repos/1/rollout/policy',
        role: 'maker',
      }).allowed,
    ).toBe(false);
    expect(
      authorizeRoute({
        method: 'POST',
        path: '/api/v1/auth/users',
        role: 'maker',
      }).allowed,
    ).toBe(false);
    expect(
      authorizeRoute({
        method: 'GET',
        path: '/api/v1/auth/users',
        role: 'maker',
      }).allowed,
    ).toBe(false);
    expect(
      authorizeRoute({
        method: 'GET',
        path: '/api/v1/auth/users',
        role: 'admin',
      }).allowed,
    ).toBe(true);
  });

  it('lets a maker reach approvals so the four-eyes policy can decide', () => {
    expect(
      authorizeRoute({
        method: 'POST',
        path: '/api/v1/runs/1/change/approve',
        role: 'maker',
      }).allowed,
    ).toBe(true);
  });
});

describe('demo override gate', () => {
  it('blocks overrides unless demo mode is on', () => {
    expect(
      checkOverrideAllowed({ override: true, demoMode: false }).allowed,
    ).toBe(false);
    expect(
      checkOverrideAllowed({ override: true, demoMode: true }).allowed,
    ).toBe(true);
    expect(
      checkOverrideAllowed({ override: false, demoMode: false }).allowed,
    ).toBe(true);
  });
});

describe('session-owned fields', () => {
  it('stamps run creation with the session name', () => {
    const body: Record<string, unknown> = { requestedBy: 'someone-else' };
    applyIdentity('POST', '/api/v1/runs', body, undefined, maker);
    expect(body.requestedBy).toBe('maker');
  });

  it('stamps run approvals with the session user id', () => {
    const body: Record<string, unknown> = { approvedBy: 'checker-id' };
    applyIdentity(
      'POST',
      '/api/v1/runs/1/change/approve',
      body,
      undefined,
      checker,
    );
    expect(body.approvedBy).toBe('checker-id');
  });

  it('stamps deployment approvals with the session name', () => {
    const body: Record<string, unknown> = { approvedBy: 'maker' };
    applyIdentity(
      'POST',
      '/api/v1/repos/1/deployments/2/rollback',
      body,
      undefined,
      admin,
    );
    expect(body.actor).toBe('admin');
    expect(body.approvedBy).toBe('admin');
  });

  it('stamps query actors on catalog routes', () => {
    const query: Record<string, unknown> = { actor: 'checker' };
    applyIdentity('POST', '/api/v1/modules/1/rebuild', undefined, query, maker);
    expect(query.actor).toBe('maker');
  });

  it('stamps actor on catalog bodies that accept it', () => {
    const body: Record<string, unknown> = { summary: 'updated' };
    applyIdentity('PATCH', '/api/v1/modules/1', body, undefined, maker);
    expect(body.actor).toBe('maker');
  });

  it('does not inject actor into DTOs that reject unknown fields', () => {
    const body: Record<string, unknown> = { enabled: true };
    applyIdentity(
      'POST',
      '/api/v1/repos/1/security/runtime',
      body,
      undefined,
      maker,
    );
    expect(body).toEqual({ enabled: true });
  });

  it('still overwrites a caller-supplied actor on any route', () => {
    const body: Record<string, unknown> = { actor: 'admin' };
    applyIdentity(
      'PATCH',
      '/api/v1/repos/1/tests/schedule',
      body,
      undefined,
      maker,
    );
    expect(body.actor).toBe('maker');
  });

  it('leaves unrelated bodies untouched', () => {
    const body: Record<string, unknown> = { name: 'repo' };
    applyIdentity('POST', '/api/v1/repos', body, undefined, maker);
    expect(body).toEqual({ name: 'repo' });
  });

  it('does not inject query actors where no query DTO accepts them', () => {
    const query: Record<string, unknown> = { page: '1' };
    applyIdentity(
      'DELETE',
      '/api/v1/repos/1/alerts/rules/2',
      undefined,
      query,
      maker,
    );
    expect(query).toEqual({ page: '1' });
  });
});

describe('request helpers', () => {
  it('parses cookies without failing on malformed pairs', () => {
    expect(
      parseCookieHeader('a=1; gantry_session=token%2Dvalue; broken'),
    ).toEqual({
      a: '1',
      gantry_session: 'token-value',
    });
  });

  it('parses and validates bootstrap accounts', () => {
    expect(parseBootstrapUsers()).toEqual([]);
    const users = parseBootstrapUsers(
      JSON.stringify([
        { name: ' maker ', password: 'long-enough', role: 'checker' },
      ]),
    );
    expect(users).toEqual([
      { name: 'maker', password: 'long-enough', role: 'checker' },
    ]);
    expect(() =>
      parseBootstrapUsers(
        JSON.stringify([{ name: 'x', password: 'short', role: 'admin' }]),
      ),
    ).toThrow();
    expect(() => parseBootstrapUsers('not json')).toThrow();
  });
});

describe('route authorization without four-eyes (default)', () => {
  it('lets any role act, except user management', () => {
    for (const role of ['maker', 'checker', 'admin'] as const) {
      expect(
        authorize({
          method: 'POST',
          path: '/runs/x/approve-change',
          role,
          requireFourEyes: false,
        }).allowed,
      ).toBe(true);
      expect(
        authorize({
          method: 'POST',
          path: '/repos/x/deploy',
          role,
          requireFourEyes: false,
        }).allowed,
      ).toBe(true);
    }
    expect(
      authorize({
        method: 'POST',
        path: '/auth/users',
        role: 'maker',
        requireFourEyes: false,
      }).allowed,
    ).toBe(false);
  });
});

describe('deleting a repository', () => {
  it('needs an admin, whether or not four-eyes is on', () => {
    for (const role of ['maker', 'checker'] as const) {
      const decision = authorizeRoute({
        method: 'DELETE',
        path: '/api/v1/repos/abc',
        role,
        requireFourEyes: false,
      });
      expect(decision.allowed).toBe(false);
      expect(decision.message).toContain('admin');
    }
    expect(
      authorizeRoute({
        method: 'DELETE',
        path: '/api/v1/repos/abc',
        role: 'admin',
        requireFourEyes: false,
      }).allowed,
    ).toBe(true);
  });

  it('leaves other DELETE routes alone', () => {
    expect(
      authorizeRoute({
        method: 'DELETE',
        path: '/api/v1/stories/abc',
        role: 'maker',
        requireFourEyes: false,
      }).allowed,
    ).toBe(true);
  });
});
