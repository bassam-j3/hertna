import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/constants/api_endpoints.dart';
import '../../../../core/network/api_client.dart';
import '../../../../core/network/photo_part.dart';
import '../../domain/entities/auth_session.dart';
import '../../../posts/data/models/post_model.dart';
import '../models/user_model.dart';

final authRemoteDataSourceProvider = Provider<AuthRemoteDataSource>((ref) {
  return AuthRemoteDataSource(ref.watch(apiClientProvider));
});

/// Wire-level auth calls. Transport failures intentionally bubble up as
/// [DioException] so the repository can distinguish a rejected session from a
/// temporary network failure.
class AuthRemoteDataSource {
  final Dio _dio;

  AuthRemoteDataSource(this._dio);

  Future<({AuthSession session, UserModel owner})> login({
    required String phone,
    required String password,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.login,
      data: {'phone': phone.trim(), 'password': password},
    );
    return _parseSession(response.data);
  }

  Future<({AuthSession session, UserModel owner})> activate({
    required String setupToken,
    required String password,
    String? name,
    String? phone,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.register,
      data: {
        'setupToken': setupToken.trim(),
        'password': password,
        if (name != null && name.trim().isNotEmpty) 'name': name.trim(),
        if (phone != null && phone.trim().isNotEmpty) 'phone': phone.trim(),
      },
    );
    return _parseSession(response.data);
  }

  Future<({AuthSession session, UserModel owner})> signup({
    required String name,
    required String phone,
    required String neighborhoodId,
    required String password,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.signup,
      data: {
        'name': name.trim(),
        'phone': phone,
        'neighborhoodId': neighborhoodId,
        'password': password,
      },
    );
    return _parseSession(response.data);
  }

  Future<List<NeighborhoodModel>> getSignupNeighborhoods() async {
    final response =
        await _dio.get<List<dynamic>>(ApiEndpoints.signupNeighborhoods);
    return (response.data ?? const [])
        .whereType<Map<String, dynamic>>()
        .map(NeighborhoodModel.fromJson)
        .where((row) => row.id.isNotEmpty)
        .toList(growable: false);
  }

  Future<({String reference, bool alreadyOpen})> requestOwnRecovery({
    required String mode,
    String? newPhone,
  }) async {
    final response = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.ownRecoveryRequest,
      data: {'mode': mode, if (newPhone != null) 'newPhone': newPhone},
    );
    final reference = response.data?['reference'];
    if (reference is! String || reference.isEmpty) {
      throw const FormatException('recovery reference missing');
    }
    return (
      reference: reference,
      alreadyOpen: response.data?['alreadyOpen'] == true,
    );
  }

  Future<void> requestRecovery({
    required String phone,
    required String mode,
    String? newPhone,
  }) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.recoveryRequest,
      data: {
        'phone': phone.trim(),
        'mode': mode,
        if (newPhone != null && newPhone.trim().isNotEmpty)
          'newPhone': newPhone.trim(),
      },
    );
  }

  Future<void> completeSetup({
    required String setupToken,
    required String password,
  }) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.credentialsSetup,
      data: {'setupToken': setupToken.trim(), 'password': password},
    );
  }

  Future<void> completePhoneChange({
    required String setupToken,
    required String password,
  }) async {
    await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.phoneChangeComplete,
      data: {'setupToken': setupToken.trim(), 'password': password},
    );
  }

  Future<UserModel> getMe() async {
    final response = await _dio.get<Map<String, dynamic>>(ApiEndpoints.me);
    final data = response.data;
    if (data == null) {
      throw DioException(
        requestOptions: response.requestOptions,
        response: response,
        message: 'EMPTY_PROFILE',
      );
    }
    return UserModel.fromJson(data);
  }

  Future<List<SessionInfo>> getSessions() async {
    final response = await _dio.get<List<dynamic>>(ApiEndpoints.sessions);
    final data = response.data ?? const [];
    return data
        .whereType<Map<String, dynamic>>()
        .map(
          (row) => SessionInfo(
            id: row['id'] is String ? row['id'] as String : '',
            transport: row['transport'] is String
                ? row['transport'] as String
                : '',
            clientClass: row['clientClass'] is String
                ? row['clientClass'] as String
                : '',
            authenticatedAt: _date(row['authenticatedAt']),
            absoluteExpiresAt: _date(row['absoluteExpiresAt']),
            lastSeenAt: _date(row['lastSeenAt']),
            revokedAt: _date(row['revokedAt']),
            revocationReason: row['revocationReason'] is String
                ? row['revocationReason'] as String
                : null,
            active: row['active'] == true,
            current: row['current'] == true,
          ),
        )
        .toList(growable: false);
  }

  Future<void> logout() async {
    await _dio.post<Map<String, dynamic>>(ApiEndpoints.logout);
  }

  Future<int> logoutAll() async {
    final response =
        await _dio.post<Map<String, dynamic>>(ApiEndpoints.logoutAll);
    final value = response.data?['revokedFamilies'];
    return value is num ? value.toInt() : 0;
  }

  Future<UserModel> updateProfile(Map<String, dynamic> data) async {
    final response =
        await _dio.patch<Map<String, dynamic>>(ApiEndpoints.updateProfile, data: data);
    final body = response.data;
    if (body == null) {
      throw DioException(
        requestOptions: response.requestOptions,
        response: response,
        message: 'EMPTY_PROFILE',
      );
    }
    return UserModel.fromJson(body);
  }

  Future<UserModel> uploadAvatar(String filePath) async {
    final formData = FormData.fromMap({
      'avatar': await photoPart(filePath),
    });
    final response = await _dio.post<Map<String, dynamic>>(
      ApiEndpoints.updateAvatar,
      data: formData,
      options: Options(contentType: 'multipart/form-data'),
    );
    final body = response.data;
    final user = body?['user'];
    if (user is Map<String, dynamic>) {
      return UserModel.fromJson(user);
    }
    throw DioException(
      requestOptions: response.requestOptions,
      response: response,
      message: 'EMPTY_PROFILE',
    );
  }

  ({AuthSession session, UserModel owner}) _parseSession(
    Map<String, dynamic>? data,
  ) {
    if (data == null) {
      throw StateError('AUTH_SESSION_UNAVAILABLE');
    }
    final accessToken = data['token'];
    final refreshToken = data['refreshToken'];
    final sessionId = data['sessionId'];
    final user = data['user'];
    if (accessToken is! String ||
        refreshToken is! String ||
        sessionId is! String ||
        user is! Map<String, dynamic>) {
      throw StateError('AUTH_SESSION_UNAVAILABLE');
    }
    final owner = UserModel.fromJson(user);
    return (
      session: AuthSession(
        accessToken: accessToken,
        refreshToken: refreshToken,
        sessionId: sessionId,
        user: owner,
      ),
      owner: owner,
    );
  }

  static DateTime? _date(dynamic value) {
    if (value is String) return DateTime.tryParse(value);
    return null;
  }
}
