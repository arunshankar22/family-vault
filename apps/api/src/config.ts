export interface AppConfig {
  port: number;
  /** postgres://... ; when absent the API uses the in-memory store (demo only). */
  databaseUrl: string | null;
  /** Where encrypted files go: local disk, or the database (handy on hosts without persistent disks). */
  blobStore: 'disk' | 'postgres';
  storageDir: string;
  auth:
    | { mode: 'jwks'; jwksUrl: string; issuer: string; audience: string }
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
  inviteTtlHours: number;
  maxFileBytes: number;
  /** Verification team's public key (base64url X25519). Proof documents are encrypted to it on the phone. */
  verifierPublicKey: string | null;
}

export const CONFIG = Symbol('AppConfig');

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const issuer = env.AUTH_ISSUER ?? 'familyvault-dev';
  const audience = env.AUTH_AUDIENCE ?? 'familyvault-api';
  let auth: AppConfig['auth'];
  if (env.AUTH_JWKS_URL) {
    auth = { mode: 'jwks', jwksUrl: env.AUTH_JWKS_URL, issuer, audience };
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
    throw new Error('Configure AUTH_JWKS_URL (real authorization server) or DEV_AUTH=true for local development');
  }
  return {
    port: Number(env.PORT ?? 3000),
    databaseUrl: env.DATABASE_URL ?? null,
    blobStore: env.BLOB_STORE === 'postgres' ? 'postgres' : 'disk',
    storageDir: env.STORAGE_DIR ?? './storage',
    auth,
    emergency: {
      waitHours: Number(env.EMERGENCY_WAIT_HOURS ?? 168),
      waitHoursDeath: Number(env.EMERGENCY_WAIT_HOURS_DEATH ?? 72),
    },
    inviteTtlHours: Number(env.INVITE_TTL_HOURS ?? 168),
    maxFileBytes: Number(env.MAX_FILE_BYTES ?? 5 * 1024 * 1024),
    verifierPublicKey: env.VERIFIER_PUBLIC_KEY || null,
  };
}
