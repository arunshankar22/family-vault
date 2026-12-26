import { HttpException, HttpStatus, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { CONFIG, type AppConfig } from '../config.js';

const WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 10;

/** Headers for the staff browser pages: scripts and styles only from this server, no framing. */
export const STAFF_CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "connect-src 'self'",
  // Feedback pictures are fetched with the admin code and shown from blob: URLs.
  "img-src 'self' blob:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** Look shared by the staff pages (app colours, light and dark). */
export const STAFF_CSS = `
:root{--primary:#005B45;--on-primary:#fff;--canvas:#FAFAF8;--surface:#fff;--ink:#003D2B;--muted:#4F655D;--line:#D5E6DF;--danger:#B42318;--gold:#FFF4D1;--on-gold:#003D2B}
@media (prefers-color-scheme:dark){:root{--primary:#65B8A5;--on-primary:#003D2B;--canvas:#00261B;--surface:#003D2B;--ink:#FFFFFF;--muted:#A7C4BA;--line:#14523F;--danger:#F2766B;--gold:#3A3410;--on-gold:#FFE8A3}}
*{box-sizing:border-box}body{margin:0;background:var(--canvas);color:var(--ink);font:16px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Inter,sans-serif}
header{padding:20px;display:flex;gap:10px;align-items:center;font-weight:600;max-width:900px;margin:0 auto}
header .logo{width:32px;height:32px;border-radius:8px;background:var(--primary);color:var(--on-primary);display:grid;place-items:center;font-size:14px}
header nav{margin-left:auto;display:flex;gap:16px;font-weight:500}header nav a{color:var(--primary)}
main{max-width:900px;margin:0 auto;padding:0 20px 48px;display:grid;gap:12px}
.card{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:16px 20px}
h1{font-size:24px;margin:0 0 4px}.muted{color:var(--muted)}.error{color:var(--danger)}
input,select,button{font:inherit;padding:10px 12px;border-radius:8px;border:1px solid var(--line);background:var(--surface);color:var(--ink)}
button{background:var(--primary);color:var(--on-primary);border:0;font-weight:600;cursor:pointer}
form,.bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.meta{display:flex;gap:8px;flex-wrap:wrap;font-size:14px;color:var(--muted);margin-bottom:6px}
.kind{font-weight:600;padding:2px 8px;border-radius:999px;background:var(--gold);color:var(--on-gold);font-size:13px;text-transform:uppercase}
.kind.crash{background:var(--danger);color:#fff}
.msg{white-space:pre-wrap;word-break:break-word}
pre{white-space:pre-wrap;word-break:break-word;font-size:13px;color:var(--muted);margin:8px 0 0}
`;

/** Links between the staff pages. */
export const STAFF_NAV = '<nav><a href="/admin/feedback">Feedback</a><a href="/admin/activity">Activity</a><a href="/admin/appearance">Appearance</a></nav>';

/**
 * The staff admin code check for the browser pages (/admin/feedback, /admin/activity, /admin/appearance).
 * Only on servers with an admin code set (test servers with DEV_AUTH); elsewhere the pages are 404.
 * Wrong codes are limited to 10 per 15 minutes per address, across all staff pages.
 */
@Injectable()
export class AdminGate {
  private readonly failures = new Map<string, { count: number; since: number }>();

  constructor(@Inject(CONFIG) private readonly config: AppConfig) {}

  /** Throws 404 when this server has no admin code. */
  enabled(): string {
    const auth = this.config.auth;
    if (auth.mode !== 'dev' || !auth.adminAccessCode) throw new NotFoundException();
    return auth.adminAccessCode;
  }

  /** Checks the x-admin-code header. */
  check(req: Request) {
    const code = this.enabled();
    // Fly's proxy puts the visitor's address in Fly-Client-IP; elsewhere use the socket address.
    const who = req.header('fly-client-ip') ?? req.ip ?? 'unknown';
    const now = Date.now();
    const f = this.failures.get(who);
    if (f && now - f.since > WINDOW_MS) this.failures.delete(who);
    if ((this.failures.get(who)?.count ?? 0) >= MAX_FAILURES) {
      throw new HttpException('Too many wrong codes. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }
    const given = req.header('x-admin-code') ?? '';
    if (!sameSecret(given, code)) {
      const cur = this.failures.get(who) ?? { count: 0, since: now };
      this.failures.set(who, { count: cur.count + 1, since: cur.since });
      throw new HttpException('Wrong code.', HttpStatus.UNAUTHORIZED);
    }
    this.failures.delete(who);
  }
}

function sameSecret(given: string, expected: string): boolean {
  const a = createHash('sha256').update(given).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}
