import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './client';
import { getUnreadNotificationCount, listNotifications, markNotificationAsRead } from './notifications';

vi.mock('./client', () => ({ apiClient: { get: vi.fn(), patch: vi.fn() } }));
const client = vi.mocked(apiClient);

describe('notifications API', () => {
  beforeEach(() => vi.clearAllMocks());

  it('loads the authenticated inbox and unread count without caching', async () => {
    client.get.mockResolvedValueOnce([]).mockResolvedValueOnce({ count: 2 });
    await listNotifications();
    await getUnreadNotificationCount();
    expect(client.get).toHaveBeenNthCalledWith(1, '/notifications', undefined, { cache: 'no-store' });
    expect(client.get).toHaveBeenNthCalledWith(2, '/notifications/unread-count', undefined, { cache: 'no-store' });
  });

  it('marks a selected notification as read using its encoded identifier', async () => {
    await markNotificationAsRead('notice/1');
    expect(client.patch).toHaveBeenCalledWith('/notifications/notice%2F1/read');
  });
});
