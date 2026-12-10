import '../../domain/entities/notification_item.dart';

class NotificationModel extends NotificationItem {
  const NotificationModel({
    required super.id,
    required super.title,
    required super.message,
    required super.type,
    required super.isRead,
    super.createdAt,
    super.deepLink,
  });

  static NotificationModel? fromJson(Object? raw) {
    if (raw is! Map<String, dynamic>) return null;
    final id = raw['id'];
    if (id is! String || id.isEmpty) return null;
    final createdAtRaw = raw['createdAt'];
    return NotificationModel(
      id: id,
      title: raw['title'] as String? ?? '',
      message: raw['message'] as String? ?? '',
      type: raw['type'] as String? ?? 'SYSTEM',
      isRead: raw['read'] == true,
      createdAt: createdAtRaw is String ? DateTime.tryParse(createdAtRaw) : null,
      deepLink: raw['deepLink'] as String?,
    );
  }
}
