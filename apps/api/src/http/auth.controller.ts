import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Inject,
  Logger,
  Optional,
  Param,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { SignJWT } from 'jose';
import type { Scope } from '@familyvault/contract';
import { CurrentUser, Public, RequireScopes, type AuthUser } from '../auth/auth.js';
import { PROVIDERS, SignInError, SOCIAL_KEYS, remoteProviderKeys, verifyIdToken, type Provider, type ProviderKeys } from '../auth/social.js';
import { CONFIG, type AppConfig } from '../config.js';
import { CLOCK, type Clock } from '../domain/vault.service.js';
import { STORE, type Store } from '../store/store.js';

const USER_SCOPES: Scope[] = ['vault.read', 'vault.write', 'share.manage', 'emergency.request'];
const ACCESS_SECONDS = 15 * 60;
const REFRESH_DAYS = 30;

/**
 * Sign in with Google, Apple or Microsoft. The phone gets an ID token from the provider and sends it
 * here; we check it against the provider's keys and our client IDs, then issue our own short session
 * and a refresh token (rotated on every use, only its hash is stored).
 */
@Controller('public/auth')
export class AuthController {
  private readonly keys: ProviderKeys;

  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(STORE) private readonly store: Store,
    @Inject(CLOCK) private readonly now: Clock,
    @Optional() @Inject(SOCIAL_KEYS) keys?: ProviderKeys,
  ) {
    this.keys = keys ?? remoteProviderKeys();
  }

  @Get('providers')
  @Public()
  providers() {
    const social = this.config.social;
    const canIssue = this.config.auth.mode !== 'jwks';
    return {
      providers: canIssue && social ? PROVIDERS.filter((p) => social[p].length > 0) : [],
      accessCodeRequired: this.config.auth.mode === 'dev' && !!this.config.auth.testAccessCode,
      testSignIn: this.config.auth.mode === 'dev',
    };
  }

  @Post('sign-in')
  @HttpCode(200)
  @Public()
  async signIn(@Body() body: { provider?: string; idToken?: string; nonce?: string; accessCode?: string }) {
    const auth = this.config.auth;
    if (auth.mode === 'jwks' || !this.config.social) throw new ForbiddenException('Sign-in is handled by another server.');
    const provider = body?.provider as Provider;
    if (!PROVIDERS.includes(provider)) throw new BadRequestException('provider must be google, apple or microsoft');
    if (typeof body.idToken !== 'string' || body.idToken.length > 8000) throw new BadRequestException('idToken is required');
    if (body.nonce !== undefined && (typeof body.nonce !== 'string' || body.nonce.length > 200)) throw new BadRequestException('bad nonce');
    if (auth.mode === 'dev' && auth.testAccessCode && !same(body.accessCode, auth.testAccessCode)) {
      throw new ForbiddenException('Enter the test access code you were given.');
    }
    const subject = await checkToken(provider, body, this.config, this.keys);
    // A sign-in linked to an existing account opens that account; otherwise it is its own account.
    const user = (await this.store.findUserByLinkedSubject(subject)) ?? (await this.store.findOrCreateUser(subject));
    return this.session(user.id, user.authSubject);
  }

  @Post('refresh')
  @HttpCode(200)
  @Public()
  async refresh(@Body() body: { refreshToken?: string }) {
    if (typeof body?.refreshToken !== 'string') throw new BadRequestException('refreshToken is required');
    const record = await this.store.takeRefreshToken(hash(body.refreshToken));
    if (!record || record.expiresAt <= this.now()) throw new UnauthorizedException('Your session has ended. Sign in again.');
    return this.session(record.userId, record.subject);
  }

  @Post('sign-out')
  @HttpCode(204)
  @Public()
  async signOut(@Body() body: { refreshToken?: string }) {
    if (typeof body?.refreshToken === 'string') await this.store.takeRefreshToken(hash(body.refreshToken));
  }

  private async session(userId: string, subject: string) {
    const auth = this.config.auth;
    if (auth.mode === 'jwks') throw new ForbiddenException();
    const now = this.now();
    const accessToken = await new SignJWT({ scope: USER_SCOPES.join(' ') })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(subject)
      .setIssuer(auth.issuer)
      .setAudience(auth.audience)
      .setIssuedAt(Math.floor(now.getTime() / 1000))
      .setExpirationTime(Math.floor(now.getTime() / 1000) + ACCESS_SECONDS)
      .sign(new TextEncoder().encode(auth.secret));
    const refreshToken = randomBytes(32).toString('base64url');
    await this.store.putRefreshToken({
      hash: hash(refreshToken),
      userId,
      subject,
      createdAt: now,
      expiresAt: new Date(now.getTime() + REFRESH_DAYS * 86_400_000),
    });
    return { accessToken, refreshToken, tokenType: 'Bearer', expiresIn: ACCESS_SECONDS };
  }
}

const log = new Logger('SignIn');

async function checkToken(
  provider: Provider,
  body: { idToken?: string; nonce?: string },
  config: AppConfig,
  keys: ProviderKeys,
): Promise<string> {
  if (!config.social) throw new ForbiddenException('Sign-in is handled by another server.');
  try {
    return (await verifyIdToken(provider, body.idToken!, config.social, keys, body.nonce)).subject;
  } catch (e) {
    if (e instanceof SignInError) {
      log.warn(`${provider} sign-in refused: ${e.reason}`);
      throw new UnauthorizedException(e.message);
    }
    throw e;
  }
}

const providerOf = (subject: string) => subject.split('|')[0];

/**
 * Sign-in methods on one account: the one it was made with, plus any linked later
 * (for example Google added to an account first made with Apple). Only provider names are shown.
 */
@Controller('v1/me/sign-in-methods')
export class SignInMethodsController {
  private readonly keys: ProviderKeys;

  constructor(
    @Inject(CONFIG) private readonly config: AppConfig,
    @Inject(STORE) private readonly store: Store,
    @Inject(CLOCK) private readonly now: Clock,
    @Optional() @Inject(SOCIAL_KEYS) keys?: ProviderKeys,
  ) {
    this.keys = keys ?? remoteProviderKeys();
  }

  @Get()
  @RequireScopes('vault.read')
  async list(@CurrentUser() user: AuthUser) {
    const me = await this.store.getUser(user.id);
    const linked = await this.store.linkedSubjects(user.id);
    return [
      { provider: providerOf(me!.authSubject), main: true, addedAt: me!.createdAt.toISOString() },
      ...linked.map((l) => ({ provider: providerOf(l.subject), main: false, addedAt: l.createdAt.toISOString() })),
    ];
  }

  @Post()
  @RequireScopes('vault.write')
  async add(@CurrentUser() user: AuthUser, @Body() body: { provider?: string; idToken?: string; nonce?: string }) {
    const provider = body?.provider as Provider;
    if (!PROVIDERS.includes(provider)) throw new BadRequestException('provider must be google, apple or microsoft');
    if (typeof body.idToken !== 'string' || body.idToken.length > 8000) throw new BadRequestException('idToken is required');
    const subject = await checkToken(provider, body, this.config, this.keys);
    const me = (await this.store.getUser(user.id))!;
    if (subject === me.authSubject) return this.list(user);
    const linkedTo = await this.store.findUserByLinkedSubject(subject);
    if (linkedTo && linkedTo.id !== user.id) throw new ConflictException('That sign-in is already linked to another FamilyVault account.');
    const own = await this.store.findUserBySubject(subject);
    // An account that never finished setup (no keys, so no vault) can be linked over; it just stops being used.
    if (own && own.id !== user.id && own.keys) {
      throw new ConflictException('That sign-in already has its own FamilyVault account. Sign in with it and delete that account first, or keep them separate.');
    }
    if (!linkedTo) await this.store.linkSubject({ subject, userId: user.id, createdAt: this.now() });
    return this.list(user);
  }

  @Delete(':provider')
  @HttpCode(204)
  @RequireScopes('vault.write')
  async remove(@CurrentUser() user: AuthUser, @Param('provider') provider: string) {
    const me = (await this.store.getUser(user.id))!;
    if (providerOf(me.authSubject) === provider) throw new ConflictException('This is the sign-in the account was made with, so it stays.');
    for (const l of await this.store.linkedSubjects(user.id)) if (providerOf(l.subject) === provider) await this.store.unlinkSubject(user.id, l.subject);
  }
}

const hash = (t: string) => createHash('sha256').update(t).digest('hex');

function same(given: unknown, expected: string): boolean {
  if (typeof given !== 'string') return false;
  const a = createHash('sha256').update(given.trim()).digest();
  const b = createHash('sha256').update(expected.trim()).digest();
  return timingSafeEqual(a, b);
}
