import { Body, Controller, ForbiddenException, HttpCode, Inject, Post } from '@nestjs/common';
import { SignJWT } from 'jose';
import { SCOPES, type Scope } from '@familyvault/contract';
import { Public } from '../auth/auth.js';
import { CONFIG, type AppConfig } from '../config.js';

const USER_SCOPES: Scope[] = ['vault.read', 'vault.write', 'share.manage', 'emergency.request'];

/**
 * Local development only: stands in for the real authorization server
 * (Keycloak, Auth0, Cognito...) so the app can be exercised end to end.
 * Only mounted when DEV_AUTH=true, and config refuses that in production.
 */
@Controller('dev')
export class DevTokenController {
  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

  @Post('token')
  @HttpCode(200)
  @Public()
  async token(@Body() body: { subject?: string; admin?: boolean }) {
    const auth = this.config.auth;
    if (auth.mode !== 'dev') throw new ForbiddenException();
    const subject = String(body?.subject ?? '').trim();
    if (!/^[a-zA-Z0-9._@-]{3,64}$/.test(subject)) throw new ForbiddenException('subject must be 3-64 simple characters');
    const scopes = body.admin ? [...SCOPES] : USER_SCOPES;
    const accessToken = await new SignJWT({ scope: scopes.join(' ') })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(`dev|${subject}`)
      .setIssuer(auth.issuer)
      .setAudience(auth.audience)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(new TextEncoder().encode(auth.secret));
    return { accessToken, tokenType: 'Bearer', expiresIn: 900, scope: scopes.join(' ') };
  }
}
