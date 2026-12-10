import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../constants/api_endpoints.dart';
import '../storage/secure_storage_service.dart';

/// Emitted only when the server rejected the session (expired, revoked,
/// blocked). A network failure never emits this event and never erases the
/// stored credentials.
class SessionExpiredEvent {
  const SessionExpiredEvent();
}

class SessionRefreshRejected implements Exception {
  const SessionRefreshRejected();
}

typedef RefreshTransport = Future<StoredSession?> Function(String refreshToken);

final authSessionManagerProvider = Provider<AuthSessionManager>((ref) {
  final storage = ref.watch(secureStorageServiceProvider);
  final refreshDio = Dio(
    BaseOptions(
      baseUrl: ApiEndpoints.baseUrl,
      connectTimeout: ApiEndpoints.connectTimeout,
      receiveTimeout: ApiEndpoints.receiveTimeout,
      headers: const {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
        'X-Client-Class': 'mobile',
      },
    ),
  );

  final manager = AuthSessionManager(
    storage,
    (refreshToken) async {
      final response = await refreshDio.post<Map<String, dynamic>>(
        ApiEndpoints.refresh,
        data: {'refreshToken': refreshToken},
      );
      final data = response.data;
      if (data == null) {
        throw const SessionRefreshRejected();
      }
      final accessToken = data['token'];
      final rotatedRefreshToken = data['refreshToken'];
      final sessionId = data['sessionId'];
      if (accessToken is! String ||
          rotatedRefreshToken is! String ||
          sessionId is! String) {
        throw const SessionRefreshRejected();
      }
      return StoredSession(
        accessToken: accessToken,
        refreshToken: rotatedRefreshToken,
        sessionId: sessionId,
      );
    },
  );

  ref.onDispose(manager.dispose);
  return manager;
});

/// Single-flight rotating bearer refresh.
///
/// Concurrent 401 responses share one refresh request. The rotated credential
/// pair is persisted before any waiting request retries. Network failures are
/// rethrown so the caller keeps the session and reports an honest offline
/// error; only a real server rejection clears credentials and notifies the auth
/// state.
class AuthSessionManager {
  final SecureStorageService _storage;
  final RefreshTransport _transport;
  final StreamController<SessionExpiredEvent> _events =
      StreamController<SessionExpiredEvent>.broadcast();

  Future<StoredSession?>? _refreshInFlight;

  AuthSessionManager(this._storage, this._transport);

  Stream<SessionExpiredEvent> get events => _events.stream;

  Future<bool> hasSession() async => (await _storage.readSession()) != null;

  Future<String?> get accessToken => _storage.accessToken;

  Future<void> adoptSession(StoredSession session) =>
      _storage.saveSession(session);

  Future<StoredSession?> refreshAccessToken() {
    final inFlight = _refreshInFlight;
    if (inFlight != null) return inFlight;

    final future = _performRefresh();
    _refreshInFlight = future;
    return future.whenComplete(() {
      if (identical(_refreshInFlight, future)) {
        _refreshInFlight = null;
      }
    });
  }

  Future<StoredSession?> _performRefresh() async {
    final current = await _storage.readSession();
    if (current == null) return null;

    try {
      final rotated = await _transport(current.refreshToken);
      if (rotated == null) {
        await _rejectIfStillCurrent(current.refreshToken);
        return null;
      }
      // A newer login may have completed while the refresh was in flight.
      // Never overwrite the newer session with an older family's credentials.
      final latest = await _storage.readSession();
      if (latest == null || latest.refreshToken != current.refreshToken) {
        return latest;
      }
      await _storage.saveSession(rotated);
      return rotated;
    } on SessionRefreshRejected {
      await _rejectIfStillCurrent(current.refreshToken);
      return null;
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      if (status == 401 || status == 403) {
        await _rejectIfStillCurrent(current.refreshToken);
        return null;
      }
      rethrow;
    }
  }

  Future<void> _rejectIfStillCurrent(String rejectedRefreshToken) async {
    final latest = await _storage.readSession();
    if (latest != null && latest.refreshToken != rejectedRefreshToken) {
      return;
    }
    await _storage.clearSession();
    if (!_events.isClosed) {
      _events.add(const SessionExpiredEvent());
    }
  }

  Future<void> clearSession({bool notify = false}) async {
    await _storage.clearSession();
    if (notify && !_events.isClosed) {
      _events.add(const SessionExpiredEvent());
    }
  }

  void dispose() {
    _events.close();
  }
}
