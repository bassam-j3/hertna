import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/network/api_failure.dart';
import '../../domain/entities/notification_item.dart';
import '../../domain/repositories/notifications_repository.dart';
import '../datasources/notifications_remote_data_source.dart';

final notificationsRepositoryProvider =
    Provider<NotificationsRepository>((ref) {
  return NotificationsRepositoryImpl(
    ref.watch(notificationsRemoteDataSourceProvider),
  );
});

class NotificationsRepositoryImpl implements NotificationsRepository {
  final NotificationsRemoteDataSource _remote;

  NotificationsRepositoryImpl(this._remote);

  Future<T> _guard<T>(Future<T> Function() action) async {
    try {
      return await action();
    } on DioException catch (error) {
      throw mapDioException(error);
    } on Failure {
      rethrow;
    } catch (_) {
      throw const ServerFailure(
        'تعذر تحميل الإشعارات أو تنفيذ الإجراء. لم يتم افتراض أي تغيير.',
      );
    }
  }

  @override
  Future<List<NotificationItem>> getNotifications() {
    return _guard(() async {
      final rows = await _remote.getNotifications();
      return rows
          .where((row) => row.id.isNotEmpty)
          .map<NotificationItem>(
            (row) => NotificationItem(
              id: row.id,
              title: row.title,
              message: row.message,
              type: row.type,
              isRead: row.isRead,
              createdAt: row.createdAt,
              deepLink: row.deepLink,
            ),
          )
          .toList(growable: false);
    });
  }

  @override
  Future<NotificationItem?> markAsRead(String id) {
    return _guard(() async {
      final row = await _remote.markAsRead(id);
      if (row == null) return null;
      return NotificationItem(
        id: row.id,
        title: row.title,
        message: row.message,
        type: row.type,
        isRead: row.isRead,
        createdAt: row.createdAt,
        deepLink: row.deepLink,
      );
    });
  }

  @override
  Future<void> markAllAsRead() => _guard(_remote.markAllAsRead);

  @override
  Future<int> deleteNotification(String id) =>
      _guard(() => _remote.deleteNotification(id));

  @override
  Future<int> clearAllNotifications() =>
      _guard(() => _remote.clearAllNotifications());
}
