import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/session/session_epoch.dart';
import '../../data/repositories/notifications_repository_impl.dart';
import '../../domain/repositories/notifications_repository.dart';
import '../../domain/entities/notification_item.dart';
import 'notifications_state.dart';

final notificationsControllerProvider = StateNotifierProvider.autoDispose<
    NotificationsController, NotificationsState>((ref) {
  // Recreated on logout/account switch, so one account's notifications never
  // survive into another session.
  ref.watch(sessionEpochProvider);
  final controller = NotificationsController(
    repository: ref.watch(notificationsRepositoryProvider),
  );
  controller.load();
  return controller;
});

class NotificationsController extends StateNotifier<NotificationsState> {
  final NotificationsRepository repository;

  NotificationsController({required this.repository})
      : super(const NotificationsState());

  Future<void> load() async {
    state = state.copyWith(isLoading: state.isEmpty, clearMessages: true);
    try {
      final list = await repository.getNotifications();
      if (!mounted) return;
      state = state.copyWith(
        isLoading: false,
        notifications: list,
      );
    } on Failure catch (failure) {
      if (!mounted) return;
      state = state.copyWith(
        isLoading: false,
        errorMessage: failure.message,
      );
    } catch (_) {
      if (!mounted) return;
      state = state.copyWith(
        isLoading: false,
        errorMessage: 'تعذر تحميل الإشعارات.',
      );
    }
  }

  Future<void> refresh() async {
    state = state.copyWith(clearMessages: true);
    try {
      final list = await repository.getNotifications();
      if (!mounted) return;
      state = state.copyWith(
        isLoading: false,
        notifications: list,
      );
    } on Failure catch (failure) {
      if (!mounted) return;
      state = state.copyWith(errorMessage: failure.message);
    }
  }

  Future<void>? _inFlightSync;

  /// Background re-read for the live unread badge (foreground poll, app
  /// resume, returning to Home). Quiet: keeps any message the notifications
  /// screen is showing, never surfaces a transient failure (the last list
  /// stays), and skips while a mark/delete action is in flight so it cannot
  /// overwrite that action's result. Overlapping calls share one request.
  Future<void> sync() {
    if (state.isActionLoading) return Future<void>.value();
    return _inFlightSync ??= _sync().whenComplete(() => _inFlightSync = null);
  }

  Future<void> _sync() async {
    try {
      final list = await repository.getNotifications();
      if (!mounted || state.isActionLoading) return;
      state = state.copyWith(isLoading: false, notifications: list);
    } catch (_) {
      // Keep the last confirmed list; the next sync tries again.
    }
  }

  Future<void> markAsRead(String id) async {
    NotificationItem? item;
    for (final row in state.notifications) {
      if (row.id == id) {
        item = row;
        break;
      }
    }
    if (item == null || item.isRead || state.isActionLoading) return;
    state = state.copyWith(isActionLoading: true, clearMessages: true);
    try {
      final updated = await repository.markAsRead(id);
      if (!mounted) return;
      final rows = state.notifications
          .map(
            (row) =>
                row.id == id ? (updated ?? row.copyWith(isRead: true)) : row,
          )
          .toList(growable: false);
      state = state.copyWith(
        isActionLoading: false,
        notifications: rows,
      );
    } on Failure catch (failure) {
      if (!mounted) return;
      state = state.copyWith(
        isActionLoading: false,
        errorMessage: failure.message,
      );
    }
  }

  Future<void> markAllAsRead() async {
    if (state.unreadCount == 0 || state.isActionLoading) return;
    state = state.copyWith(isActionLoading: true, clearMessages: true);
    try {
      await repository.markAllAsRead();
      if (!mounted) return;
      state = state.copyWith(
        isActionLoading: false,
        notifications: state.notifications
            .map((row) => row.copyWith(isRead: true))
            .toList(growable: false),
      );
    } on Failure catch (failure) {
      if (!mounted) return;
      state = state.copyWith(
        isActionLoading: false,
        errorMessage: failure.message,
      );
    }
  }

  Future<void> deleteNotification(String id) async {
    if (state.isActionLoading) return;
    state = state.copyWith(isActionLoading: true, clearMessages: true);
    try {
      final deleted = await repository.deleteNotification(id);
      if (!mounted) return;
      if (deleted == 0) {
        await refresh();
        if (!mounted) return;
        state = state.copyWith(
          isActionLoading: false,
          noticeMessage:
              'لم يُحذف الإشعار لأنه يوثّق إشعاراً مسلّماً يجب الاحتفاظ به.',
        );
        return;
      }
      state = state.copyWith(
        isActionLoading: false,
        notifications: state.notifications
            .where((row) => row.id != id)
            .toList(growable: false),
      );
    } on Failure catch (failure) {
      if (!mounted) return;
      state = state.copyWith(
        isActionLoading: false,
        errorMessage: failure.message,
      );
    }
  }

  Future<void> clearAll() async {
    if (state.isEmpty || state.isActionLoading) return;
    state = state.copyWith(isActionLoading: true, clearMessages: true);
    try {
      final deleted = await repository.clearAllNotifications();
      if (!mounted) return;
      await refresh();
      if (!mounted) return;
      final retained = state.notifications.length;
      state = state.copyWith(
        isActionLoading: false,
        noticeMessage: retained == 0
            ? null
            : 'احتُفظ بـ $retained إشعاراً لأنها توثّق إشعارات مسلّمة. حُذف $deleted.',
      );
    } on Failure catch (failure) {
      if (!mounted) return;
      state = state.copyWith(
        isActionLoading: false,
        errorMessage: failure.message,
      );
    }
  }

  void clearMessages() {
    state = state.copyWith(clearMessages: true);
  }
}
