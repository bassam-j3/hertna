import '../entities/notification_item.dart';

abstract class NotificationsRepository {
  Future<List<NotificationItem>> getNotifications();

  Future<NotificationItem?> markAsRead(String id);

  Future<void> markAllAsRead();

  /// Returns the number of rows the server actually deleted. A delivered
  /// provenance notification is retained by design.
  Future<int> deleteNotification(String id);

  Future<int> clearAllNotifications();
}
