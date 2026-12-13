import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getUnreadNotificationCount, listNotifications, markNotificationAsRead } from '../../lib/api/notifications';
import { NotificationInbox } from './notification-inbox';

vi.mock('../../lib/api/notifications', () => ({
  getUnreadNotificationCount: vi.fn(),
  listNotifications: vi.fn(),
  markNotificationAsRead: vi.fn(),
}));

const initial = [{ id: 'n1', userId: 'u1', type: 'booking_confirmation', category: 'booking', title: 'Booking confirmed', message: 'Your booking is confirmed.', readAt: null, createdAt: '2026-12-10T10:00:00.000Z' }] as const;

describe('notification inbox', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(listNotifications).mockResolvedValue([...initial]);
    vi.mocked(getUnreadNotificationCount).mockResolvedValue({ count: 1 });
    vi.mocked(markNotificationAsRead).mockResolvedValue({ ...initial[0], readAt: '2026-12-11T10:00:00.000Z' });
  });

  it('shows persistent notifications and unread count, and marks a notification read', async () => {
    render(<NotificationInbox />);
    expect(await screen.findByText('Booking confirmed')).toBeInTheDocument();
    expect(screen.getByText('1 unread')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Mark as read' }));
    await waitFor(() => expect(screen.getByText('0 unread')).toBeInTheDocument());
    expect(await screen.findByText('Read')).toBeInTheDocument();
    expect(markNotificationAsRead).toHaveBeenCalledWith('n1');
  });

  it('renders the empty state', async () => {
    vi.mocked(listNotifications).mockResolvedValue([]);
    vi.mocked(getUnreadNotificationCount).mockResolvedValue({ count: 0 });
    render(<NotificationInbox />);
    expect(await screen.findByText('You’re all caught up')).toBeInTheDocument();
  });

  it('paginates notifications in ten-item pages without omitting records', async () => {
    const notifications = Array.from({ length: 23 }, (_, index) => ({
      ...initial[0],
      id: `n${index + 1}`,
      title: `Notification ${index + 1}`,
    }));
    vi.mocked(listNotifications).mockResolvedValue(notifications);

    render(<NotificationInbox />);

    const pagination = await screen.findByRole('navigation', { name: 'Pagination for notifications' });
    expect(pagination).toHaveTextContent('Page 1 of 3');
    expect(screen.getAllByRole('heading', { level: 2, name: /^Notification \d+$/ })).toHaveLength(10);
    expect(screen.queryByRole('heading', { level: 2, name: 'Notification 11' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(pagination).toHaveTextContent('Page 2 of 3');
    expect(screen.getByRole('heading', { level: 2, name: 'Notification 11' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(pagination).toHaveTextContent('Page 3 of 3');
    expect(screen.getAllByRole('heading', { level: 2, name: /^Notification \d+$/ })).toHaveLength(3);
    expect(screen.getByRole('heading', { level: 2, name: 'Notification 23' })).toBeInTheDocument();
  });

  it('shows a retryable error without hiding the inbox heading', async () => {
    vi.mocked(listNotifications).mockRejectedValue(new Error('offline'));
    render(<NotificationInbox />);
    expect(await screen.findByText('Notifications unavailable')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
