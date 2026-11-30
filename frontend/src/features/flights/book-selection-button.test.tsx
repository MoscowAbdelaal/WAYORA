import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../../components/auth/auth-provider';
import { BookSelectionButton } from './book-selection-button';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('../../components/auth/auth-provider', () => ({ useAuth: vi.fn() }));
const auth = vi.mocked(useAuth);
const href = '/flight-bookings/new?tripType=one-way&flightId=f1&cabinId=c1&passengers=2';

function session(user: unknown, loading = false) {
  auth.mockReturnValue({ user, loading } as ReturnType<typeof useAuth>);
}

describe('selecting a flight and cabin (FLT-11, ACC-10)', () => {
  beforeEach(() => push.mockReset());

  it('hands a signed-in traveler the selection for the booking flow', () => {
    session({ id: 'u1', role: 'Registered User' });
    render(<BookSelectionButton href={href} label="Select" description="Economy on MS777" />);
    fireEvent.click(screen.getByRole('button', { name: 'Select: Economy on MS777' }));
    expect(push).toHaveBeenCalledWith(href);
  });

  it('sends a guest to login and back to the same selection', () => {
    session(null);
    render(<BookSelectionButton href={href} label="Select" />);
    const button = screen.getByRole('button', { name: 'Select' });
    expect(button).toHaveTextContent('Log in to select');
    fireEvent.click(button);
    expect(push).toHaveBeenCalledWith(`/login?returnTo=${encodeURIComponent(href)}`);
  });

  it('waits for the session check before allowing a choice', () => {
    session(null, true);
    render(<BookSelectionButton href={href} label="Select" />);
    expect(screen.getByRole('button')).toBeDisabled();
  });
});
