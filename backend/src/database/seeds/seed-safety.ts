export type SeedMode = 'seed' | 'reset' | 'verify';

export interface SeedTarget {
  uri: string;
  databaseName: string;
  mode: SeedMode;
}

const SAFE_DATABASE_MARKER = /(?:^|[-_])(seed|dev|development|test)(?:[-_]|$)/i;
const LOCAL_MONGO_HOSTS = new Set(['localhost', '127.0.0.1']);

/** Fails closed unless the URI unambiguously targets a separate development/seed database. */
export function validateSeedTarget(
  env: NodeJS.ProcessEnv,
  mode: SeedMode,
  args: readonly string[] = [],
): SeedTarget {
  if (env.NODE_ENV?.toLowerCase() === 'production') {
    throw new Error('Seed commands refuse to run when NODE_ENV=production');
  }

  const uri = env.MONGODB_URI_SEED?.trim();
  if (!uri) throw new Error('MONGODB_URI_SEED must point to a dedicated seed/development database');
  if (env.MONGODB_URI && uri === env.MONGODB_URI.trim()) {
    throw new Error('MONGODB_URI_SEED must not equal MONGODB_URI');
  }

  const parsed = parseMongoUri(uri);
  if (mode !== 'verify' && !LOCAL_MONGO_HOSTS.has(parsed.host.toLowerCase())) {
    throw new Error('Seed and reset commands require a local MongoDB host (localhost or 127.0.0.1)');
  }
  const primaryUri = env.MONGODB_URI?.trim();
  if (primaryUri) {
    let primaryDatabaseName: string | undefined;
    try {
      primaryDatabaseName = parseMongoUri(primaryUri).databaseName;
    } catch {
      // An unrelated malformed placeholder URI does not provide a comparable database name.
    }
    if (primaryDatabaseName && primaryDatabaseName === parsed.databaseName) {
      throw new Error('Seed database must not have the same name as the configured application database');
    }
  }
  const configuredName = env.SEED_DB_NAME?.trim();
  if (!parsed.databaseName) throw new Error('MONGODB_URI_SEED must include an explicit database name');
  if (configuredName && configuredName !== parsed.databaseName) {
    throw new Error('SEED_DB_NAME must exactly match the database name in MONGODB_URI_SEED');
  }
  if (!SAFE_DATABASE_MARKER.test(parsed.databaseName)) {
    throw new Error('Seed database name must clearly contain a dev, development, seed, or test marker');
  }

  const keys = [env.STRIPE_SECRET_KEY, env.STRIPE_PUBLISHABLE_KEY, env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY, env.NEXT_PUBLIC_STRIPE_SECRET_KEY];
  if (keys.some((key) => /^(?:sk|pk)_live_/i.test(key?.trim() ?? ''))) {
    throw new Error('Seed commands refuse to run when a live Stripe key is configured');
  }

  if (mode === 'reset' && !args.includes('--confirm')) {
    throw new Error('Reset requires an explicit --confirm argument');
  }

  return { uri, databaseName: parsed.databaseName, mode };
}

function parseMongoUri(uri: string): { databaseName: string; host: string } {
  let parsed: URL;
  try {
    parsed = new URL(uri);
  } catch {
    throw new Error('MONGODB_URI_SEED is not a valid MongoDB connection URI');
  }
  if (parsed.protocol !== 'mongodb:' && parsed.protocol !== 'mongodb+srv:') {
    throw new Error('MONGODB_URI_SEED must use mongodb:// or mongodb+srv://');
  }
  return {
    databaseName: decodeURIComponent(parsed.pathname.replace(/^\//, '').split('/')[0] ?? ''),
    host: parsed.hostname,
  };
}
