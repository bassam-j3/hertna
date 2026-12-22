import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/constants/api_endpoints.dart';
import '../../../../core/network/api_client.dart';
import '../models/initiative_model.dart';

final initiativesRemoteDataSourceProvider =
    Provider<InitiativesRemoteDataSource>(
  (ref) => InitiativesRemoteDataSource(ref.watch(apiClientProvider)),
);

class InitiativesRemoteDataSource {
  final Dio _dio;

  InitiativesRemoteDataSource(this._dio);

  Future<List<InitiativeModel>> fetchAll() async {
    final response = await _dio.get<List<dynamic>>(ApiEndpoints.initiatives);
    return (response.data ?? const [])
        .whereType<Map<String, dynamic>>()
        // Staff accounts also receive initiatives still under review; those
        // are handled on the dashboard.
        .where((row) =>
            row['moderationStatus'] == null ||
            row['moderationStatus'] == 'APPROVED')
        .map(InitiativeModel.fromJson)
        .toList(growable: false);
  }

  Future<InitiativeModel> fetchOne(String id) async {
    final response =
        await _dio.get<Map<String, dynamic>>(ApiEndpoints.initiative(id));
    return InitiativeModel.fromJson(response.data!);
  }

  Future<void> join(String id) =>
      _dio.put<dynamic>(ApiEndpoints.initiativeMembership(id));

  Future<void> leave(String id) =>
      _dio.delete<dynamic>(ApiEndpoints.initiativeMembership(id));

  Future<String?> fetchVenue(String id) async {
    final response =
        await _dio.get<Map<String, dynamic>>(ApiEndpoints.initiativeVenue(id));
    final location = response.data?['location'];
    return location is String && location.trim().isNotEmpty
        ? location.trim()
        : null;
  }
}
