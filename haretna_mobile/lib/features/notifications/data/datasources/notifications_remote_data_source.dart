import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/constants/api_endpoints.dart';
import '../../../../core/network/api_client.dart';
import '../models/notification_model.dart';

final notificationsRemoteDataSourceProvider =
    Provider<NotificationsRemoteDataSource>((ref) {
  return NotificationsRemoteDataSource(ref.watch(apiClientProvider));
});

/// Real recipient notification calls. Notification creation is never exposed:
/// the server refuses caller-authored notifications.
class NotificationsRemoteDataSource {
  final Dio _dio;

  NotificationsRemoteDataSource(this._dio);

  Future<List<NotificationModel>> getNotifications() async {
    final response = await _dio.get<List<dynamic>>(ApiEndpoints.notifications);
    final rows = response.data ?? const [];
    return rows
        .map(NotificationModel.fromJson)
        .whereType<NotificationModel>()
        .toList(growable: false);
  }

  Future<NotificationModel?> markAsRead(String id) async {
    final response = await _dio.patch<Map<String, dynamic>>(
      ApiEndpoints.readNotification(id),
    );
    return NotificationModel.fromJson(response.data);
  }

  Future<void> markAllAsRead() async {
    await _dio.patch<Map<String, dynamic>>(ApiEndpoints.readAllNotifications);
  }

  Future<int> deleteNotification(String id) async {
    final response = await _dio.delete<Map<String, dynamic>>(
      ApiEndpoints.deleteNotification(id),
    );
    final count = response.data?['count'];
    return count is num ? count.toInt() : 0;
  }

  Future<int> clearAllNotifications() async {
    final response = await _dio.delete<Map<String, dynamic>>(
      ApiEndpoints.clearAllNotifications,
    );
    final count = response.data?['count'];
    return count is num ? count.toInt() : 0;
  }
}
