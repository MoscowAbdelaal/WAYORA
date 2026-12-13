import { seedInitialAdmin, initialAdminConfigFromEnv } from './admin.seeder';
import { verifyPassword } from '../../modules/auth/password-hasher';
import { AccountStatus, UserRole } from '../../modules/auth/schemas/user.schema';

describe('initial admin seeder', () => {
  const config = { email: ' Admin@Example.com ', password: 'AdminPass2026', name: '  Setup Admin ' };

  it('creates an active administrator with a salted password hash', async () => {
    const users = modelMock();
    const result = await seedInitialAdmin(users, config);

    expect(result).toEqual({ email: 'admin@example.com', created: true });
    expect(users.create).toHaveBeenCalledWith(expect.objectContaining({
      email: 'admin@example.com',
      name: 'Setup Admin',
      role: UserRole.Administrator,
      status: AccountStatus.Active,
      termsAndPrivacyConsent: true,
    }));
    const document = users.create.mock.calls[0][0];
    expect(document.passwordHash).not.toBe(config.password);
    expect(await verifyPassword(config.password, document.passwordHash)).toBe(true);
  });

  it('does not create a duplicate or rehash an existing administrator', async () => {
    const users = modelMock({ role: UserRole.Administrator });
    const result = await seedInitialAdmin(users, config);

    expect(result).toEqual({ email: 'admin@example.com', created: false });
    expect(users.create).not.toHaveBeenCalled();
  });

  it('rejects an existing non-administrator with the configured email', async () => {
    const users = modelMock({ role: UserRole.RegisteredUser });
    await expect(seedInitialAdmin(users, config)).rejects.toThrow('belongs to a non-administrator account');
    expect(users.create).not.toHaveBeenCalled();
  });

  it('requires credentials from environment configuration', () => {
    expect(() => initialAdminConfigFromEnv({})).toThrow('ADMIN_EMAIL and ADMIN_PASSWORD');
    expect(() => initialAdminConfigFromEnv({ ADMIN_EMAIL: '', ADMIN_PASSWORD: '' })).toThrow(
      'ADMIN_EMAIL and ADMIN_PASSWORD',
    );
    expect(initialAdminConfigFromEnv({ ADMIN_EMAIL: 'admin@example.com', ADMIN_PASSWORD: 'AdminPass2026' })).toEqual({
      email: 'admin@example.com',
      password: 'AdminPass2026',
      name: 'WAYORA Administrator',
    });
  });
});

function modelMock(existing?: { role: UserRole }) {
  return {
    createIndexes: jest.fn().mockResolvedValue([]),
    findOne: jest.fn().mockResolvedValue(existing ?? null),
    create: jest.fn().mockResolvedValue(undefined),
  };
}
