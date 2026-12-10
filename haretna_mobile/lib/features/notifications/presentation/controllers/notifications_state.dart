import '../../domain/entities/notification_item.dart';

class NotificationsState {
  final bool isLoading;
  final bool isActionLoading;
  final String? errorMessage;
  final String? noticeMessage;
  final List<NotificationItem> notifications;

  const NotificationsState({
    this.isLoading = false,
    this.isActionLoading = false,
    this.errorMessage,
    this.noticeMessage,
    this.notifications = const [],
  });

  int get unreadCount => notifications.where((item) => !item.isRead).length;

  bool get isEmpty => notifications.isEmpty;

  NotificationsState copyWith({
    bool? isLoading,
    bool? isActionLoading,
    String? errorMessage,
    String? noticeMessage,
    List<NotificationItem>? notifications,
    bool clearMessages = false,
  }) {
    return NotificationsState(
      isLoading: isLoading ?? this.isLoading,
      isActionLoading: isActionLoading ?? this.isActionLoading,
      errorMessage:
          clearMessages ? null : (errorMessage ?? this.errorMessage),
      noticeMessage:
          clearMessages ? null : (noticeMessage ?? this.noticeMessage),
      notifications: notifications ?? this.notifications,
    );
  }
}
