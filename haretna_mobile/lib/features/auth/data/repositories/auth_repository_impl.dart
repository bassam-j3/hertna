import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../../core/errors/failures.dart';
import '../../../../core/network/api_failure.dart';
import '../../../../core/session/auth_session_manager.dart';
import '../../../../core/storage/secure_storage_service.dart';
import '../../../../core/utils/phone.dart';
import '../../../posts/domain/entities/neighborhood.dart';
import '../../domain/entities/auth_session.dart';
import '../../domain/entities/user.dart';
import '../../domain/repositories/auth_repository.dart';
import '../datasources/auth_remote_data_source.dart';
import '../models/user_model.dart';

final authRepositoryProvider = Provider<AuthRepository>((ref) {
  return AuthRepositoryImpl(
    ref.watch(authRemoteDataSourceProvider),
    ref.watch(secureStorageServiceProvider),
    ref.watch(authSessionManagerProvider),
  );
});

class AuthRepositoryImpl implements AuthRepository {
  final AuthRemoteDataSource _remote;
  final SecureStorageService _storage;
  final AuthSessionManager _sessions;

  AuthRepositoryImpl(this._remote, this._storage, this._sessions);

  @override
  Future<AuthSession> login({
    required String phone,
    required String password,
  }) async {
    try {
      final result = await _remote.login(
        phone: normalizeSyrianPhone(phone),
        password: password,
      );
      return await _adopt(result.session, result.owner);
    } on DioException catch (error) {
      throw mapLoginDioException(error);
    } on StateError {
      throw const AuthFailure('تعذر تأكيد الجلسة. يرجى المحاولة مجدداً.');
    }
  }

  @override
  Future<AuthSession> activate({
    required String setupToken,
    required String password,
    String? name,
    String? phone,
  }) async {
    try {
      final result = await _remote.activate(
        setupToken: setupToken,
        password: password,
        name: name,
        phone: phone == null ? null : normalizeSyrianPhone(phone),
      );
      return await _adopt(result.session, result.owner);
    } on DioException catch (error) {
      throw mapDioException(error);
    } on StateError {
      throw const AuthFailure('تعذر تأكيد الجلسة. يرجى المحاولة مجدداً.');
    }
  }

  @override
  Future<AuthSession> signup({
    required String name,
    required String phone,
    required String neighborhoodId,
    required String password,
  }) async {
    try {
      final result = await _remote.signup(
        name: name,
        phone: normalizeSyrianPhone(phone),
        neighborhoodId: neighborhoodId,
        password: password,
      );
      return await _adopt(result.session, result.owner);
    } on DioException catch (error) {
      throw mapDioException(error);
    } on StateError {
      throw const AuthFailure('تعذر تأكيد الجلسة. يرجى المحاولة مجدداً.');
    }
  }

  @override
  Future<List<Neighborhood>> getSignupNeighborhoods() async {
    try {
      return await _remote.getSignupNeighborhoods();
    } on DioException catch (error) {
      throw mapDioException(error);
    }
  }

  /// The server deliberately returns the same accepted response for every
  /// recoverable/unrecoverable phone. This method only reports accepted, never
  /// "account found", and no SMS is claimed.
  @override
  Future<RecoveryReceipt> requestOwnRecovery({
    required String mode,
    String? newPhone,
  }) async {
    try {
      return await _remote.requestOwnRecovery(
        mode: mode,
        newPhone: newPhone == null ? null : normalizeSyrianPhone(newPhone),
      );
    } on DioException catch (error) {
      throw mapDioException(error);
    } on FormatException {
      throw const ServerFailure('لم يؤكد الخادم تسجيل الطلب. حاول مجدداً.');
    }
  }

  @override
  Future<void> requestRecovery({
    required String phone,
    required String mode,
    String? newPhone,
  }) async {
    try {
      await _remote.requestRecovery(
        phone: normalizeSyrianPhone(phone),
        mode: mode,
        newPhone: newPhone == null ? null : normalizeSyrianPhone(newPhone),
      );
    } on DioException catch (error) {
      throw mapDioException(error);
    }
  }

  @override
  Future<void> completeSetup({
    required String setupToken,
    required String password,
  }) async {
    try {
      await _remote.completeSetup(setupToken: setupToken, password: password);
    } on DioException catch (error) {
      throw mapDioException(error);
    }
  }

  @override
  Future<void> completePhoneChange({
    required String setupToken,
    required String password,
  }) async {
    try {
      await _remote.completePhoneChange(
        setupToken: setupToken,
        password: password,
      );
    } on DioException catch (error) {
      throw mapDioException(error);
    }
  }

  Future<AuthSession> _adopt(AuthSession session, User owner) async {
    // A new login always replaces the previous account's credentials and every
    // account-scoped cache.
    await _storage.clearSession();
    await _sessions.adoptSession(
      StoredSession(
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        sessionId: session.sessionId,
      ),
    );

    var user = owner;
    try {
      user = await _remote.getMe();
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (status == 401 || status == 403) {
        await _storage.clearSession();
        throw const AuthFailure(
          'تم رفض الجلسة بعد تسجيل الدخول. يرجى المحاولة مجدداً.',
        );
      }
      // Login already succeeded. Keep the owner projection and let the first
      // online refresh enrich role/admission; no privileged surface is shown
      // from an unverified default.
      user = owner;
    }
    await _cache(user);
    return AuthSession(
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
      sessionId: session.sessionId,
      user: user,
    );
  }

  @override
  Future<User> getCurrentUser() async {
    try {
      final user = await _remote.getMe();
      await _cache(user);
      return user;
    } on DioException catch (error) {
      throw mapDioException(error);
    }
  }

  @override
  Future<User?> readCachedUser() async {
    final raw = await _storage.getUserRaw();
    if (raw == null || raw.isEmpty) return null;
    try {
      final decoded = jsonDecode(raw);
      if (decoded is Map<String, dynamic>) {
        return UserModel.fromJson(decoded);
      }
    } catch (_) {
      return null;
    }
    return null;
  }

  @override
  Future<List<SessionInfo>> getSessions() async {
    try {
      return await _remote.getSessions();
    } on DioException catch (error) {
      throw mapDioException(error);
    }
  }

  /// Local credentials are always removed after the server call, even when the
  /// network is down. The caller awaits this cleanup before exposing the login
  /// screen.
  @override
  Future<void> logout() async {
    try {
      await _remote.logout();
    } catch (_) {
      // Server logout is best-effort; local invalidation is mandatory.
    } finally {
      await clearLocalSession();
    }
  }

  @override
  Future<int> logoutAll() async {
    try {
      final revoked = await _remote.logoutAll();
      return revoked;
    } on DioException catch (error) {
      throw mapDioException(error);
    } finally {
      await clearLocalSession();
    }
  }

  @override
  Future<void> clearLocalSession() => _storage.clearSession();

  @override
  Future<User> updateProfile({
    String? name,
    String? city,
    String? neighborhood,
    String? bio,
  }) async {
    final payload = <String, dynamic>{};
    if (name != null) payload['name'] = name.trim();
    if (city != null) payload['city'] = city.trim();
    if (neighborhood != null) payload['neighborhood'] = neighborhood.trim();
    if (bio != null) payload['bio'] = bio.trim();
    if (payload.isEmpty) {
      return getCurrentUser();
    }

    try {
      final fallback = await readCachedUser();
      final updated = await _remote.updateProfile(payload);
      final merged = UserModel.fromJson(updated.toJson(), fallback: fallback);
      await _cache(merged);
      return merged;
    } on DioException catch (error) {
      throw mapDioException(error);
    }
  }

  @override
  Future<User> uploadAvatar(String filePath) async {
    try {
      final fallback = await readCachedUser();
      final updated = await _remote.uploadAvatar(filePath);
      final merged = UserModel.fromJson(updated.toJson(), fallback: fallback);
      await _cache(merged);
      return merged;
    } on DioException catch (error) {
      throw mapDioException(error);
    }
  }

  Future<void> _cache(User user) async {
    final model = user is UserModel
        ? user
        : UserModel.fromJson(
            {
              'id': user.id,
              'name': user.name,
              'avatar': user.avatar,
              'city': user.city,
              'neighborhood': user.neighborhood,
              'phone': user.phone,
              'bio': user.bio,
              'isVerified': user.isVerified,
              'joinedDate': user.joinedDate?.toIso8601String(),
              'phoneVerified': user.phoneVerified,
              'status': user.accountStatus,
              'warnings': user.warnings,
              'userType': user.userType,
              'ratingAverage': user.ratingAverage,
              'ratingCount': user.ratingCount,
              'completedHelpCount': user.completedHelpCount,
              'role': user.role,
              'admission': user.admission,
              'neighborhoodId': user.neighborhoodId,
              'committeeNeighborhoodIds': user.committeeNeighborhoodIds,
              '_count': {
                'posts': user.postsCount,
                'givenRatings': user.givenRatingsCount,
                'receivedRatings': user.receivedRatingsCount,
              },
            },
          );
    await _storage.saveUserRaw(jsonEncode(model.toJson()));
  }
}
