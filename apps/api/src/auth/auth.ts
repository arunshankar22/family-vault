import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import type { Scope } from '@familyvault/contract';
import { CONFIG, type AppConfig } from '../config.js';
import { STORE, type Store } from '../store/store.js';

export interface AuthUser {
  id: string;
  subject: string;
  scopes: Set<Scope>;
}

const SCOPES_KEY = 'fv:scopes';
const PUBLIC_KEY = 'fv:public';

/** Every route needs a bearer token with all of these scopes. */
export const RequireScopes = (...scopes: Scope[]) => SetMetadata(SCOPES_KEY, scopes);
export const Public = () => SetMetadata(PUBLIC_KEY, true);

export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthUser => {
  return ctx.switchToHttp().getRequest().user;
});

/**
 * Checks signature, expiry, issuer and audience on every call, then scopes.
 * Record-level checks (owner, nominee, released) happen in the domain service.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  private readonly verify: (token: string) => Promise<JWTPayload>;

  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(CONFIG) config: AppConfig,
    @Inject(STORE) private readonly store: Store,
  ) {
    const { auth } = config;
    const opts = { issuer: auth.issuer, audience: auth.audience, algorithms: undefined as string[] | undefined };
    if (auth.mode === 'jwks') {
      const jwks = createRemoteJWKSet(new URL(auth.jwksUrl));
      opts.algorithms = ['RS256', 'ES256', 'EdDSA'];
      this.verify = async (t) => (await jwtVerify(t, jwks, opts)).payload;
    } else {
      const key = new TextEncoder().encode(auth.secret);
      opts.algorithms = ['HS256'];
      this.verify = async (t) => (await jwtVerify(t, key, opts)).payload;
    }
  }

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers?.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) throw new UnauthorizedException('Sign in to continue.');

    let payload: JWTPayload;
    try {
      payload = await this.verify(token);
    } catch {
      throw new UnauthorizedException('Your session has ended. Sign in again.');
    }
    if (!payload.sub) throw new UnauthorizedException('Token has no subject.');

    const granted = new Set(
      (typeof payload.scope === 'string' ? payload.scope.split(' ') : []).filter(Boolean) as Scope[],
    );
    const needed = this.reflector.getAllAndOverride<Scope[]>(SCOPES_KEY, targets) ?? [];
    if (needed.length === 0) throw new ForbiddenException('Route has no scope policy.'); // fail closed
    for (const s of needed) if (!granted.has(s)) throw new ForbiddenException(`Missing scope ${s}.`);

    const user = await this.store.findOrCreateUser(payload.sub);
    req.user = { id: user.id, subject: payload.sub, scopes: granted } satisfies AuthUser;
    return true;
  }
}
