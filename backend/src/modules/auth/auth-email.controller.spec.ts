import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { AuthSessionService } from './auth-session.service';

describe('AuthController email verification', () => {
  let controller: AuthController;

  const authService = {
    verifyEmail: jest.fn(),
    resendVerificationEmail: jest.fn(),
  };

  beforeEach(() => {
    jest.clearAllMocks();

    controller = new AuthController(
      authService as unknown as AuthService,
      {} as AuthSessionService,
    );
  });

  it('verifies an email using the supplied token', async () => {
    authService.verifyEmail.mockResolvedValue({
      message: 'Email address verified successfully',
    });

    const result = await controller.verifyEmail({
      token: 'a'.repeat(64),
    });

    expect(authService.verifyEmail).toHaveBeenCalledWith(
      'a'.repeat(64),
    );

    expect(result).toEqual({
      message: 'Email address verified successfully',
    });
  });

  it('allows users to request another verification email', async () => {
    authService.resendVerificationEmail.mockResolvedValue({
      message:
        'If the account requires verification, a verification link will be sent.',
    });

    const result = await controller.resendVerificationEmail({
      email: 'amina@example.com',
    });

    expect(
      authService.resendVerificationEmail,
    ).toHaveBeenCalledWith('amina@example.com');

    expect(result.message).toContain(
      'If the account requires verification',
    );
  });
});