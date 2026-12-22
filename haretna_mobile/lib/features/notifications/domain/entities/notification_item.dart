import '../notification_localizer.dart';

class NotificationItem {
  final String id;
  final String title;
  final String message;
  final String type;
  final bool isRead;
  final DateTime? createdAt;
  final String? deepLink;

  const NotificationItem({
    required this.id,
    required this.title,
    required this.message,
    required this.type,
    required this.isRead,
    this.createdAt,
    this.deepLink,
  });

  NotificationItem copyWith({
    bool? isRead,
  }) {
    return NotificationItem(
      id: id,
      title: title,
      message: message,
      type: type,
      isRead: isRead ?? this.isRead,
      createdAt: createdAt,
      deepLink: deepLink,
    );
  }

  /// Arabic title/message for display (legacy English rows are translated;
  /// Arabic rows are shown as is).
  LocalizedNotification get localized => localizeNotification(
        type: type,
        title: title,
        message: message,
      );

  /// Maps only participant-authorized server paths. Web-only initiative and
  /// admin links are deliberately ignored on mobile.
  String? get mobileRoute {
    final link = deepLink?.trim();
    if (link == null || link.isEmpty) return null;
    if (link.startsWith('/exchanges/')) {
      final id = link.substring('/exchanges/'.length);
      if (id.isEmpty || id.contains('/')) return null;
      return '/exchanges/$id';
    }
    if (link.startsWith('/disputes/')) {
      final id = link.substring('/disputes/'.length);
      if (id.isEmpty || id.contains('/')) return null;
      return '/disputes/$id';
    }
    if (link == '/disputes') {
      // The mobile client has no participant dispute list endpoint; exchanges
      // are the honest fallback surface.
      return '/swaps';
    }
    if (link == '/account') return '/profile';
    return null;
  }
}
