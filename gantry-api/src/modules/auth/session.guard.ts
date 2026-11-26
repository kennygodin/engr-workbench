import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import {
  applyIdentity,
  authorizeRoute,
  checkOverrideAllowed,
  isPublicRoute,
  parseCookieHeader,
  SESSION_COOKIE,
  type SessionIdentity,
} from './auth-policy';

type AuthedRequest = Request & { user?: SessionIdentity };

/** Every HTTP request passes through here: no client-supplied identity is trusted. */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const req = http.getRequest<AuthedRequest>();
    const token = parseCookieHeader(req.headers.cookie)[SESSION_COOKIE];
    const identity = token ? await this.auth.identityForToken(token) : null;
    req.user = identity ?? undefined;

    if (isPublicRoute(req.method, req.path)) return true;
    if (!identity) throw new UnauthorizedException('Sign in to continue');

    const decision = authorizeRoute({
      method: req.method,
      path: req.path,
      role: identity.role,
    });
    if (!decision.allowed) throw new ForbiddenException(decision.message);

    const body = req.body as Record<string, unknown> | undefined;
    const override = checkOverrideAllowed({
      override: body?.override,
      demoMode: this.config.get<boolean>('gantry.authDemoMode') === true,
    });
    if (!override.allowed) throw new ForbiddenException(override.message);

    applyIdentity(
      req.method,
      req.path,
      body,
      req.query as Record<string, unknown>,
      identity,
    );
    return true;
  }
}
