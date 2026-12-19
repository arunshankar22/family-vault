export interface AppConfig {
  port: number;
  /** postgres://... ; when absent the API uses the in-memory store (demo only). */
  databaseUrl: string | null;
  /**
   * Where encrypted files go: S3-compatible object storage (recommended), local disk,
   * or the database (handy on hosts without persistent disks).
   */
  blobStore: 'disk' | 'postgres' | 's3';
  /** Object storage settings when blobStore is 's3'. */
  s3: { bucket: string; region: string; endpoint: string | null; forcePathStyle: boolean } | null;
  storageDir: string;
  auth:
    | { mode: 'jwks'; jwksUrl: string; issuer: string; audience: string }
    /** The API signs its own sessions after a Google, Apple or Microsoft sign-in (no separate auth server). */
    | { mode: 'self'; secret: string; issuer: string; audience: string }
    | {
        mode: 'dev';
        secret: string;
        issuer: string;
        audience: string;
        /** When set (hosted test server), POST /dev/token requires this code. */
        testAccessCode: string | null;
        /** Required for staff (admin) tokens when testAccessCode is set. */
        adminAccessCode: string | null;
      };
  emergency: {
    /** Waiting period the Keeper can cancel within. */
    waitHours: number;
    /** Shorter wait when the reason is death (proof is still checked before release). */
    waitHoursDeath: number;
  };
  checkIn: {
    /** Shortest check-in interval, grace or per-nominee wait accepted (a day in production, minutes on the test server). */
    minHours: number;
    /** How often the server looks for missed check-ins. 0 turns the timer off (tests call the sweep directly). */
    sweepSeconds: number;
  };
  /** Staff Activity page: days to keep usage events and installs (ACTIVITY_RETENTION_DAYS, default 90). */
  activityRetentionDays: number;
  inviteTtlHours: number;
  maxFileBytes: number;
  /** Verification team's public key (base64url X25519). Proof documents are encrypted to it on the phone. */
  verifierPublicKey: string | null;
  /**
   * Sign in with Google, Apple or Microsoft: the client IDs (audiences) their ID tokens must be for.
   * An empty list turns that provider off. Needs auth mode 'self' or 'dev'.
   */
  social?: SocialConfig;
}

export interface SocialConfig {
  google: string[];
  apple: string[];
  microsoft: string[];
}

export const CONFIG = Symbol('AppConfig');

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const issuer = env.AUTH_ISSUER ?? 'familyvault-dev';
  const audience = env.AUTH_AUDIENCE ?? 'familyvault-api';
  let auth: AppConfig['auth'];
  if (env.AUTH_JWKS_URL) {
    auth = { mode: 'jwks', jwksUrl: env.AUTH_JWKS_URL, issuer, audience };
  } else if (env.AUTH_TOKEN_SECRET && env.DEV_AUTH !== 'true') {
    if (env.AUTH_TOKEN_SECRET.length < 32) throw new Error('AUTH_TOKEN_SECRET must be at least 32 characters');
    auth = { mode: 'self', secret: env.AUTH_TOKEN_SECRET, issuer, audience };
  } else if (env.DEV_AUTH === 'true') {
    if (env.NODE_ENV === 'production') throw new Error('DEV_AUTH must not be used in production');
    const secret = env.DEV_AUTH_SECRET;
    if (!secret || secret.length < 32) throw new Error('DEV_AUTH_SECRET must be at least 32 characters');
    const testAccessCode = env.TEST_ACCESS_CODE || null;
    const adminAccessCode = env.ADMIN_ACCESS_CODE || null;
    if (testAccessCode && testAccessCode.length < 8) throw new Error('TEST_ACCESS_CODE must be at least 8 characters');
    if (adminAccessCode && adminAccessCode.length < 16) throw new Error('ADMIN_ACCESS_CODE must be at least 16 characters');
    auth = { mode: 'dev', secret, issuer, audience, testAccessCode, adminAccessCode };
  } else {
    throw new Error('Configure AUTH_TOKEN_SECRET (sign in with Google/Apple/Microsoft), AUTH_JWKS_URL (separate authorization server) or DEV_AUTH=true for local development');
  }
  return {
    port: Number(env.PORT ?? 3000),
    databaseUrl: env.DATABASE_URL ?? null,
    blobStore: blobStoreFrom(env),
    s3: s3From(env),
    storageDir: env.STORAGE_DIR ?? './storage',
    auth,
    emergency: {
      waitHours: Number(env.EMERGENCY_WAIT_HOURS ?? 168),
      waitHoursDeath: Number(env.EMERGENCY_WAIT_HOURS_DEATH ?? 72),
    },
    checkIn: {
      minHours: Number(env.CHECKIN_MIN_HOURS ?? 24),
      sweepSeconds: Number(env.CHECKIN_SWEEP_SECONDS ?? 60),
    },
    inviteTtlHours: Number(env.INVITE_TTL_HOURS ?? 168),
    activityRetentionDays: Math.max(1, Number(env.ACTIVITY_RETENTION_DAYS ?? 90) || 90),
    maxFileBytes: Number(env.MAX_FILE_BYTES ?? 5 * 1024 * 1024),
    verifierPublicKey: env.VERIFIER_PUBLIC_KEY || null,
    social: {
      google: list(env.GOOGLE_CLIENT_IDS),
      apple: list(env.APPLE_AUDIENCES),
      microsoft: list(env.MICROSOFT_CLIENT_IDS),
    },
  };
}

const list = (v: string | undefined) => (v ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/** S3_* names, or the AWS_* / BUCKET_NAME names that `fly storage create` (Tigris) sets. */
function s3From(env: NodeJS.ProcessEnv): AppConfig['s3'] {
  const bucket = env.S3_BUCKET || env.BUCKET_NAME;
  if (!bucket) return null;
  return {
    bucket,
    region: env.S3_REGION || env.AWS_REGION || 'auto',
    endpoint: env.S3_ENDPOINT || env.AWS_ENDPOINT_URL_S3 || null,
    forcePathStyle: env.S3_FORCE_PATH_STYLE === 'true',
  };
}

/** BLOB_STORE=auto uses object storage once a bucket is configured, and the database until then. */
function blobStoreFrom(env: NodeJS.ProcessEnv): AppConfig['blobStore'] {
  const v = env.BLOB_STORE ?? 'disk';
  if (v === 'auto') return s3From(env) ? 's3' : 'postgres';
  if (v === 's3' && !s3From(env)) throw new Error('BLOB_STORE=s3 needs S3_BUCKET (or BUCKET_NAME)');
  if (v === 's3' || v === 'postgres') return v;
  return 'disk';
}
