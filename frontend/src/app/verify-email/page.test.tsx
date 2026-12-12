import { describe, expect, it } from 'vitest';
import VerifyEmailPage from './page';

describe('/verify-email route', () => {
  it('passes a single URL token into the verification flow', async () => {
    const page = await VerifyEmailPage({ searchParams: Promise.resolve({ token: 'mail-token' }) });
    expect(page.props.token).toBe('mail-token');
  });

  it('treats missing or repeated query tokens as absent', async () => {
    const missing = await VerifyEmailPage({ searchParams: Promise.resolve({}) });
    const repeated = await VerifyEmailPage({ searchParams: Promise.resolve({ token: ['first', 'second'] }) });
    expect(missing.props.token).toBeNull();
    expect(repeated.props.token).toBeNull();
  });
});
