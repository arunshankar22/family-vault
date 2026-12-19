import { BadRequestException, Body, Controller, ForbiddenException, HttpCode, Inject, Post } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { SignJWT } from 'jose';
import { SCOPES, type Scope } from '@familyvault/contract';
import { Public } from '../auth/auth.js';
import { CONFIG, type AppConfig } from '../config.js';

const USER_SCOPES: Scope[] = ['vault.read', 'vault.write', 'share.manage', 'emergency.request'];

/**
 * Stands in for the real authorization server (Keycloak, Auth0, Cognito...) on
 * local machines and the hosted test server, so the app can be exercised end to end.
 * Only mounted when DEV_AUTH=true, and config refuses that when NODE_ENV=production.
 * On the hosted test server, TEST_ACCESS_CODE keeps strangers out and staff tokens
 * need the separate ADMIN_ACCESS_CODE.
 */
@Controller('dev')
export class DevTokenController {
  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

  @Post('token')
  @HttpCode(200)
  @Public()
  async token(@Body() body: { subject?: string; admin?: boolean; accessCode?: string; adminCode?: string }) {
    const auth = this.config.auth;
    if (auth.mode !== 'dev') throw new ForbiddenException();
    if (auth.testAccessCode && !same(body?.accessCode, auth.testAccessCode)) {
      throw new ForbiddenException('Enter the test access code you were given.');
    }
    const admin = body?.admin === true;
    if (admin && auth.testAccessCode && !(auth.adminAccessCode && same(body?.adminCode, auth.adminAccessCode))) {
      throw new ForbiddenException('Staff access needs the admin code.');
    }
    const subject = String(body?.subject ?? '').trim();
    if (!/^[a-zA-Z0-9._@-]{3,64}$/.test(subject)) throw new BadRequestException('subject must be 3-64 simple characters');
    const scopes = admin ? [...SCOPES] : USER_SCOPES;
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

function same(given: unknown, expected: string): boolean {
  if (typeof given !== 'string') return false;
  // Phones add stray spaces; the code is a shared test password, not a secret key.
  const a = createHash('sha256').update(given.trim()).digest();
  const b = createHash('sha256').update(expected.trim()).digest();
  return timingSafeEqual(a, b);
}
