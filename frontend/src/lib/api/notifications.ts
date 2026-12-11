import { apiClient } from './client';

export type NotificationType =
  | 'booking_confirmation'
  | 'booking_cancellation'
  | 'refund_update'
  | 'flight_schedule_change'
  | 'account_suspension'
  | 'provider_suspension';

export type NotificationCategory = 'booking' | 'refund' | 'flight' | 'account' | 'provider';

export interface AppNotification {
  id: string;
  userId: string;
  type: NotificationType;
  category: NotificationCategory;
  title: string;
  message: string;
  eventId?: string;
  bookingId?: string;
  readAt: string | null;
  createdAt?: string;
}

export function listNotifications(): Promise<AppNotification[]> {
  return apiClient.get<AppNotification[]>('/notifications', undefined, { cache: 'no-store' });
}

export function getUnreadNotificationCount(): Promise<{ count: number }> {
  return apiClient.get<{ count: number }>('/notifications/unread-count', undefined, { cache: 'no-store' });
}

export function markNotificationAsRead(id: string): Promise<AppNotification> {
  return apiClient.patch<AppNotification>(`/notifications/${encodeURIComponent(id)}/read`);
}
