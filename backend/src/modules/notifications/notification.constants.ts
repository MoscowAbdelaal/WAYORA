export enum NotificationCategory {
  Booking = 'booking',
  Refund = 'refund',
  Flight = 'flight',
  Account = 'account',
  Provider = 'provider',
}

export enum NotificationType {
  BookingConfirmation = 'booking_confirmation',
  BookingCancellation = 'booking_cancellation',
  RefundUpdate = 'refund_update',
  FlightScheduleChange = 'flight_schedule_change',
  AccountSuspension = 'account_suspension',
  ProviderSuspension = 'provider_suspension',
}

export const NOTIFICATION_CATEGORY_BY_TYPE: Record<NotificationType, NotificationCategory> = {
  [NotificationType.BookingConfirmation]: NotificationCategory.Booking,
  [NotificationType.BookingCancellation]: NotificationCategory.Booking,
  [NotificationType.RefundUpdate]: NotificationCategory.Refund,
  [NotificationType.FlightScheduleChange]: NotificationCategory.Flight,
  [NotificationType.AccountSuspension]: NotificationCategory.Account,
  [NotificationType.ProviderSuspension]: NotificationCategory.Provider,
};
