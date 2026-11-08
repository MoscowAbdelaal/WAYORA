import { Model } from 'mongoose';
import { hashPassword } from '../../modules/auth/password-hasher';
import { AccountStatus, User, UserRole } from '../../modules/auth/schemas/user.schema';

export interface InitialAdminConfig {
  email: string;
  password: string;
  name?: string;
}

export interface AdminSeedResult {
  email: string;
  created: boolean;
}

/**
 * Creates the one setup-time administrator without exposing a registration route.
 * Existing accounts are never overwritten, making repeated seed runs safe.
 */
export async function seedInitialAdmin(
  users: Pick<Model<User>, 'createIndexes' | 'findOne' | 'create'>,
  config: InitialAdminConfig,
): Promise<AdminSeedResult> {
  const email = config.email.trim().toLowerCase();
  const password = config.password;
  const name = (config.name ?? 'WAYORA Administrator').trim();

  validateAdminConfig(email, password, name);
  await users.createIndexes();

  const existing = await users.findOne({ email });
  if (existing) {
    if (existing.role !== UserRole.Administrator) {
      throw new Error(`Cannot seed administrator: ${email} belongs to a non-administrator account`);
    }
    return { email, created: false };
  }

  await users.create({
    name,
    email,
    passwordHash: await hashPassword(password),
    role: UserRole.Administrator,
    status: AccountStatus.Active,
    termsAndPrivacyConsent: true,
    mustChangePassword: false,
  });

  return { email, created: true };
}

export function initialAdminConfigFromEnv(env: NodeJS.ProcessEnv = process.env): InitialAdminConfig {
  const email = env.ADMIN_EMAIL?.trim();
  const password = env.ADMIN_PASSWORD;
  const name = env.ADMIN_NAME?.trim() || 'WAYORA Administrator';
  if (!email || !password) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set in backend/.env before running the seed');
  }
  return { email, password, name };
}

function validateAdminConfig(email: string, password: string, name: string): void {
  if (!email || !/^\S+@\S+\.\S+$/.test(email)) throw new Error('ADMIN_EMAIL must be a valid email address');
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error('ADMIN_PASSWORD must contain at least 8 characters, one letter, and one digit');
  }
  if (!name) throw new Error('ADMIN_NAME must not be blank');
}
