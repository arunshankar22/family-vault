import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import type { ActivityRequest, InstallPing } from '@familyvault/contract';
import { CONFIG, type AppConfig } from '../config.js';
import { STORE, type ActivityRecord, type InstallRecord, type Store, type UserRecord } from '../store/store.js';
import { CLOCK, type Clock } from './vault.service.js';

const DAY = 86_400_000;
/** Screen route patterns only: no digits or upper case, so a record id cannot be sent as a screen. */
const SCREEN = /^[a-z_()[\]/-]{1,80}$/;
const SIGN_IN_METHODS = new Set(['google', 'apple', 'microsoft', 'test']);
/** Days shown in the charts and screen counts (older events are kept for timelines until retention). */
const SUMMARY_DAYS = 30;

export class ActivityRejected extends Error {}

const methodOf = (subject: string) => {
  const p = subject.split('|')[0];
  return p === 'dev' ? 'test' : p;
};

/**
 * Usage for the staff Activity page: installs, sign-ins, sessions and screens visited.
 * Privacy: only route patterns, sign-in methods, app version/OS, the person's own first name and times.
 * Never vault contents, typed text, search terms, file names or family members' names.
 * Everything is deleted after ACTIVITY_RETENTION_DAYS (default 90).
 */
@Injectable()
export class ActivityService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly log = new Logger('Activity');
  private timer: NodeJS.Timeout | null = null;

  constructor(
    @Inject(STORE) private readonly store: Store,
    @Inject(CLOCK) private readonly now: Clock,
    @Inject(CONFIG) private readonly config: AppConfig,
  ) {}

  onApplicationBootstrap() {
    // Prune once soon after start, then every 6 hours. Tests (sweepSeconds 0) call prune() directly.
    if (this.config.checkIn.sweepSeconds <= 0) return;
    setTimeout(() => void this.prune().catch(() => undefined), 30_000).unref();
    this.timer = setInterval(() => void this.prune().catch((e) => this.log.error(`prune failed: ${(e as Error).message}`)), 6 * 3600_000);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  async prune(): Promise<number> {
    const n = await this.store.pruneActivity(new Date(this.now().getTime() - this.config.activityRetentionDays * DAY));
    if (n) this.log.log(`removed ${n} activity event(s) older than ${this.config.activityRetentionDays} days`);
    return n;
  }

  async install(body: InstallPing) {
    const now = this.now();
    await this.store.upsertInstall({
      installId: body.installId,
      userId: null,
      platform: body.app?.platform ?? null,
      os: body.app?.os ?? null,
      version: body.app?.version ?? null,
      displayName: null,
      firstSeen: now,
      lastSeen: now,
    });
  }

  async record(userId: string, body: ActivityRequest) {
    const now = this.now();
    const oldest = now.getTime() - 7 * DAY;
    const events: ActivityRecord[] = [];
    for (const e of body.events) {
      let name: string | null = null;
      if (e.kind === 'screen') {
        if (!e.name || !SCREEN.test(e.name)) throw new ActivityRejected('A screen must be a route pattern such as item/[id].');
        name = e.name;
      } else if (e.kind === 'sign_in') {
        if (!e.name || !SIGN_IN_METHODS.has(e.name)) throw new ActivityRejected('Unknown sign-in method.');
        name = e.name;
      }
      // Phones keep events while offline for a short while; clocks drift, so clamp to the server's time.
      const t = Math.min(Date.parse(e.at), now.getTime());
      if (!(t >= oldest)) continue;
      events.push({ userId, installId: body.installId, kind: e.kind, name, platform: body.app?.platform ?? null, at: new Date(t) });
    }
    const displayName = body.displayName?.replace(/\s+/g, ' ').trim().slice(0, 60) || null;
    await this.store.upsertInstall({
      installId: body.installId,
      userId,
      platform: body.app?.platform ?? null,
      os: body.app?.os ?? null,
      version: body.app?.version ?? null,
      displayName,
      firstSeen: events[0]?.at ?? now,
      lastSeen: now,
    });
    await this.store.addActivity(events);
  }

  /** Everything the Activity page shows except timelines. Days are counted in the viewer's time zone. */
  async summary(tzOffsetMinutes: number) {
    const now = this.now();
    const since = new Date(now.getTime() - SUMMARY_DAYS * DAY);
    const [users, installs, events] = await Promise.all([this.store.listUsers(), this.store.listInstalls(), this.store.listActivitySince(since)]);
    const shift = -tzOffsetMinutes * 60_000; // getTimezoneOffset() is minutes behind UTC
    const dayOf = (d: Date) => new Date(d.getTime() + shift).toISOString().slice(0, 10);

    const days = new Map<string, { installs: number; signIns: number; active: Set<string> }>();
    for (let i = SUMMARY_DAYS - 1; i >= 0; i--) days.set(dayOf(new Date(now.getTime() - i * DAY)), { installs: 0, signIns: 0, active: new Set() });
    for (const i of installs) days.get(dayOf(i.firstSeen)) && days.get(dayOf(i.firstSeen))!.installs++;

    const screens = new Map<string, { visits: number; users: Set<string> }>();
    const perUser = new Map<string, { sessions: number; screens: number; signIns: number; last: Date | null }>();
    const recentSignIns: { userId: string; method: string; platform: string | null; at: Date }[] = [];
    for (const e of events) {
      const day = days.get(dayOf(e.at));
      day?.active.add(e.userId);
      const u = perUser.get(e.userId) ?? { sessions: 0, screens: 0, signIns: 0, last: null };
      u.last = e.at;
      if (e.kind === 'app_open') u.sessions++;
      if (e.kind === 'screen') {
        u.screens++;
        const s = screens.get(e.name!) ?? { visits: 0, users: new Set() };
        s.visits++;
        s.users.add(e.userId);
        screens.set(e.name!, s);
      }
      if (e.kind === 'sign_in') {
        u.signIns++;
        if (day) day.signIns++;
        recentSignIns.push({ userId: e.userId, method: e.name!, platform: e.platform, at: e.at });
      }
      perUser.set(e.userId, u);
    }

    // The install a person used most recently gives their name, phone and app version.
    const latestInstall = new Map<string, InstallRecord>();
    for (const i of installs) {
      if (!i.userId) continue;
      const cur = latestInstall.get(i.userId);
      if (!cur || i.lastSeen > cur.lastSeen) latestInstall.set(i.userId, i);
    }
    const nameOf = (u: UserRecord) => latestInstall.get(u.id)?.displayName ?? null;
    const byId = new Map(users.map((u) => [u.id, u]));
    const activeSince = (ms: number) => new Set(events.filter((e) => e.at.getTime() >= now.getTime() - ms).map((e) => e.userId)).size;

    const count = <K extends string | null>(list: K[]) => {
      const m = new Map<string, number>();
      for (const k of list) m.set(k ?? 'unknown', (m.get(k ?? 'unknown') ?? 0) + 1);
      return [...m].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n);
    };

    return {
      generatedAt: now.toISOString(),
      retentionDays: this.config.activityRetentionDays,
      summaryDays: SUMMARY_DAYS,
      totals: {
        installs: installs.length,
        installsLast7: installs.filter((i) => i.firstSeen.getTime() >= now.getTime() - 7 * DAY).length,
        accounts: users.length,
        activeToday: activeSince(DAY),
        activeLast7: activeSince(7 * DAY),
        signInsLast7: events.filter((e) => e.kind === 'sign_in' && e.at.getTime() >= now.getTime() - 7 * DAY).length,
      },
      days: [...days].map(([date, d]) => ({ date, installs: d.installs, signIns: d.signIns, activeUsers: d.active.size })),
      platforms: count(installs.map((i) => i.platform)),
      versions: count(installs.map((i) => i.version)),
      screens: [...screens]
        .map(([name, s]) => ({ name, visits: s.visits, users: s.users.size }))
        .sort((a, b) => b.visits - a.visits),
      users: users
        .map((u) => {
          const a = perUser.get(u.id);
          const i = latestInstall.get(u.id);
          return {
            id: u.id,
            short: u.id.slice(0, 8),
            name: nameOf(u),
            method: methodOf(u.authSubject),
            platform: i?.platform ?? null,
            version: i?.version ?? null,
            createdAt: u.createdAt.toISOString(),
            lastActive: (a?.last ?? i?.lastSeen ?? null)?.toISOString() ?? null,
            sessions: a?.sessions ?? 0,
            screens: a?.screens ?? 0,
            signIns: a?.signIns ?? 0,
          };
        })
        .sort((a, b) => (b.lastActive ?? '').localeCompare(a.lastActive ?? '')),
      recentSignIns: recentSignIns
        .reverse()
        .slice(0, 50)
        .map((s) => {
          const u = byId.get(s.userId);
          return { userId: s.userId, short: s.userId.slice(0, 8), name: u ? nameOf(u) : null, method: s.method, platform: s.platform, at: s.at.toISOString() };
        }),
    };
  }

  /** One person's events, newest first (at most 1000). */
  async timeline(userId: string) {
    const events = await this.store.listUserActivity(userId, 1000);
    return events.map((e) => ({ kind: e.kind, name: e.name, platform: e.platform, at: e.at.toISOString() }));
  }
}
