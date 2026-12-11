import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema } from '@slotter/shared';
import type { Request, Response } from 'express';
import type { z } from 'zod';
import { AuthService } from './auth.service.js';
import { AuthGuard, CurrentUser } from './guards.js';
import { clearSessionCookie, SessionService, setSessionCookie, type AuthUser } from './session.js';

const STRICT = { default: { limit: 10, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly sessions: SessionService) {}

  @Post('register')
  @Throttle(STRICT)
  async register(@Body({ schema: registerSchema }) body: z.output<typeof registerSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { user, session } = await this.auth.register(body, req.headers['user-agent']);
    setSessionCookie(res, session.token, session.expiresAt);
    return this.auth.me(user.id);
  }

  @Post('login')
  @HttpCode(200)
  @Throttle(STRICT)
  async login(@Body({ schema: loginSchema }) body: z.output<typeof loginSchema>, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const { user, session } = await this.auth.login(body.email, body.password, req.headers['user-agent']);
    setSessionCookie(res, session.token, session.expiresAt);
    return this.auth.me(user.id);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    if (req.user) await this.sessions.revoke(req.user.sessionId);
    clearSessionCookie(res);
  }

  /**
   * The current session for the web app: `{ user: null }` (200) when signed out, so a visitor's page
   * load does not produce a failed request. `/me` keeps answering 401 for API clients.
   */
  @Get('session')
  async session(@Req() req: Request) {
    return { user: req.user ? await this.auth.me(req.user.id) : null };
  }

  @Get('me')
  @UseGuards(AuthGuard)
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  @Post('forgot-password')
  @HttpCode(202)
  @Throttle({ default: { limit: 5, ttl: 15 * 60_000 } })
  async forgot(@Body({ schema: forgotPasswordSchema }) body: z.output<typeof forgotPasswordSchema>) {
    await this.auth.forgotPassword(body.email);
    return { message: 'If an account exists for this e-mail, a reset link has been sent.' };
  }

  @Post('reset-password')
  @HttpCode(204)
  @Throttle(STRICT)
  async reset(@Body({ schema: resetPasswordSchema }) body: z.output<typeof resetPasswordSchema>) {
    await this.auth.resetPassword(body.token, body.password);
  }
}
