import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request, Response } from 'express';
import type { SessionIdentity } from './auth-policy';
import {
  parseCookieHeader,
  SESSION_COOKIE,
  SESSION_TTL_MS,
} from './auth-policy';
import { AuthService } from './auth.service';
import { CreateUserDto, LoginDto } from './auth.dto';

type AuthedRequest = Request & { user?: SessionIdentity };

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService,
  ) {}

  @Post('login')
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { token, user } = await this.auth.login(dto.username, dto.password);
    res.cookie(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: this.config.get<string>('app.nodeEnv') === 'production',
      maxAge: SESSION_TTL_MS,
      path: '/',
    });
    return user;
  }

  @Post('logout')
  async logout(
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const token = parseCookieHeader(req.headers.cookie)[SESSION_COOKIE];
    if (token) await this.auth.logout(token);
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  }

  @Get('me')
  me(@Req() req: AuthedRequest) {
    if (!req.user) throw new UnauthorizedException('Sign in to continue');
    return req.user;
  }

  /** Public so the login page can show (or hide) the audited demo override. */
  @Get('config')
  configPublic() {
    return {
      demoMode: this.auth.demoMode,
      requireFourEyes: this.auth.requireFourEyes,
    };
  }

  @Get('users')
  users() {
    return this.auth.listUsers();
  }

  @Post('users')
  createUser(@Body() dto: CreateUserDto) {
    return this.auth.createUser(dto);
  }
}
