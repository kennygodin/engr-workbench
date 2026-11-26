import { describe, expect, it } from 'bun:test';
import {
  evaluateDependencyManifest,
  evaluateRuntimeResponse,
  type RuntimeResponse,
} from './runtime-security.rules';

function response(overrides: Partial<RuntimeResponse> = {}): RuntimeResponse {
  return {
    url: 'https://demo.example.test',
    status: 200,
    headers: {
      'strict-transport-security': 'max-age=31536000',
      'content-security-policy': "default-src 'self'",
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
    },
    body: '<html><body>Healthy app</body></html>',
    ...overrides,
  };
}

describe('runtime security rules', () => {
  it('is quiet for a healthy response with security headers', () => {
    expect(evaluateRuntimeResponse(response())).toEqual([]);
  });

  it('flags missing security headers', () => {
    const findings = evaluateRuntimeResponse(response({ headers: {} }));
    expect(findings.map((finding) => finding.title)).toContain(
      'Missing HSTS header',
    );
    expect(findings.map((finding) => finding.title)).toContain(
      'Missing Content-Security-Policy header',
    );
  });

  it('flags directory listings and stack traces', () => {
    const findings = evaluateRuntimeResponse(
      response({
        body: 'Index of /\n<p>at Object.<anonymous> Error: boom</p>',
      }),
    );
    expect(findings.map((finding) => finding.title)).toEqual(
      expect.arrayContaining([
        'Directory listing exposed',
        'Stack trace exposed to users',
      ]),
    );
  });

  it('redacts exposed credentials', () => {
    const secret = 'AKIA1234567890ABCDEF';
    const findings = evaluateRuntimeResponse(
      response({ body: `token=${secret}` }),
    );
    const secretFinding = findings.find(
      (finding) => finding.category === 'secret',
    );
    expect(secretFinding?.severity).toBe('critical');
    expect(secretFinding?.evidence).not.toContain(secret);
    expect(secretFinding?.evidence).toContain('…');
  });

  it('reports error statuses without header noise', () => {
    const findings = evaluateRuntimeResponse(
      response({ status: 503, headers: {}, body: 'oops' }),
    );
    expect(findings).toHaveLength(1);
    expect(findings[0].title).toContain('HTTP 503');
  });

  it('matches vulnerable dependencies and ignores fixed versions', () => {
    const vulnerable = evaluateDependencyManifest(
      JSON.stringify({ dependencies: { lodash: '4.17.20' } }),
    );
    expect(vulnerable).toHaveLength(1);
    expect(vulnerable[0].title).toContain('CVE-2021-23337');

    expect(
      evaluateDependencyManifest(
        JSON.stringify({ dependencies: { lodash: '4.17.21' } }),
      ),
    ).toEqual([]);
  });

  it('ignores malformed manifests', () => {
    expect(evaluateDependencyManifest('not json')).toEqual([]);
  });
});
