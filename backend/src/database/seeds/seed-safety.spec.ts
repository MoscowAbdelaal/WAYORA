import { validateSeedTarget } from './seed-safety';

const safeEnvironment = () => ({
  NODE_ENV: 'development',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/wayora',
  MONGODB_URI_SEED: 'mongodb://127.0.0.1:27017/wayora_seed',
  SEED_DB_NAME: 'wayora_seed',
  STRIPE_SECRET_KEY: 'sk_test_placeholder',
});

describe('seed target safety', () => {
  it('accepts a clearly named, separate seed database', () => {
    expect(validateSeedTarget(safeEnvironment(), 'seed')).toEqual({
      uri: 'mongodb://127.0.0.1:27017/wayora_seed',
      databaseName: 'wayora_seed',
      mode: 'seed',
    });
  });

  it.each([
    ['production environment', () => ({ ...safeEnvironment(), NODE_ENV: 'production' }), 'seed', []],
    ['missing dedicated URI', () => ({ ...safeEnvironment(), MONGODB_URI_SEED: undefined }), 'seed', []],
    ['shared database URI', () => ({ ...safeEnvironment(), MONGODB_URI_SEED: 'mongodb://127.0.0.1:27017/wayora' }), 'seed', []],
    ['same application database with different URI text', () => ({ ...safeEnvironment(), MONGODB_URI: 'mongodb://shared.example:27017/wayora_seed' }), 'seed', []],
    ['ambiguous database name', () => ({ ...safeEnvironment(), MONGODB_URI_SEED: 'mongodb://127.0.0.1:27017/wayora' }), 'seed', []],
    ['database name mismatch', () => ({ ...safeEnvironment(), SEED_DB_NAME: 'wayora_test' }), 'seed', []],
    ['live Stripe secret', () => ({ ...safeEnvironment(), STRIPE_SECRET_KEY: 'sk_live_example' }), 'seed', []],
    ['live Stripe publishable key', () => ({ ...safeEnvironment(), NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_live_example' }), 'verify', []],
    ['reset without confirmation', safeEnvironment, 'reset', []],
  ] as const)('rejects %s', (_case, env, mode, args) => {
    expect(() => validateSeedTarget(env(), mode, args)).toThrow();
  });

  it('allows reset only with the explicit confirmation flag', () => {
    expect(validateSeedTarget(safeEnvironment(), 'reset', ['--confirm']).mode).toBe('reset');
  });
});
