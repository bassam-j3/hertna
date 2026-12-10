import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/session/auth_session_manager.dart';
import 'package:haretna_mobile/core/storage/secure_storage_service.dart';

import 'fakes/fake_repositories.dart';

StoredSession _session(String suffix) => StoredSession(
      accessToken: 'access-$suffix',
      refreshToken: 'refresh-$suffix',
      sessionId: 'session-$suffix',
    );

DioException _networkError() => DioException.connectionError(
      requestOptions: RequestOptions(path: '/auth/refresh'),
      reason: 'offline',
    );

DioException _rejected() {
  final options = RequestOptions(path: '/auth/refresh');
  return DioException(
    requestOptions: options,
    response: Response<void>(requestOptions: options, statusCode: 401),
    type: DioExceptionType.badResponse,
  );
}

void main() {
  group('AuthSessionManager', () {
    test('concurrent 401 refreshes share one rotating request', () async {
      final store = MemorySecureKeyValueStore();
      final storage = SecureStorageService.withStore(store);
      await storage.saveSession(_session('old'));

      var calls = 0;
      final gate = Completer<void>();
      final manager = AuthSessionManager(storage, (refreshToken) async {
        calls++;
        expect(refreshToken, 'refresh-old');
        await gate.future;
        return _session('new');
      });
      addTearDown(manager.dispose);

      final futures = List.generate(3, (_) => manager.refreshAccessToken());
      await Future<void>.delayed(Duration.zero);
      expect(calls, 1);

      gate.complete();
      final results = await Future.wait(futures);

      expect(calls, 1);
      expect(results.map((row) => row?.refreshToken), everyElement('refresh-new'));
      final saved = await storage.readSession();
      expect(saved?.accessToken, 'access-new');
      expect(saved?.refreshToken, 'refresh-new');
      expect(saved?.sessionId, 'session-new');
    });

    test('network failure preserves the session and emits no expiry', () async {
      final store = MemorySecureKeyValueStore();
      final storage = SecureStorageService.withStore(store);
      await storage.saveSession(_session('old'));
      await storage.saveUserRaw('{"id":"u1"}');
      await storage.saveSwapPostId('s1', 'p1');

      var expired = 0;
      final manager = AuthSessionManager(storage, (_) async {
        throw _networkError();
      });
      addTearDown(manager.dispose);
      final sub = manager.events.listen((_) => expired++);
      addTearDown(sub.cancel);

      await expectLater(manager.refreshAccessToken(), throwsA(isA<DioException>()));

      final saved = await storage.readSession();
      expect(saved?.accessToken, 'access-old');
      expect(saved?.refreshToken, 'refresh-old');
      expect(await storage.getUserRaw(), '{"id":"u1"}');
      expect(await storage.getSwapPostId('s1'), 'p1');
      expect(expired, 0);
    });

    test('server rejection clears every user-scoped value and emits expiry',
        () async {
      final store = MemorySecureKeyValueStore();
      final storage = SecureStorageService.withStore(store);
      await storage.saveSession(_session('old'));
      await storage.saveUserRaw('{"id":"u1"}');
      await storage.saveSwapPostId('s1', 'p1');

      var expired = 0;
      final manager = AuthSessionManager(storage, (_) async {
        throw _rejected();
      });
      addTearDown(manager.dispose);
      final sub = manager.events.listen((_) => expired++);
      addTearDown(sub.cancel);

      final result = await manager.refreshAccessToken();
      await Future<void>.delayed(Duration.zero);

      expect(result, isNull);
      expect(await storage.readSession(), isNull);
      expect(await storage.getUserRaw(), isNull);
      expect(await storage.getSwapPostId('s1'), isNull);
      expect(expired, 1);
    });

    test('null transport result is treated as rejection', () async {
      final storage =
          SecureStorageService.withStore(MemorySecureKeyValueStore());
      await storage.saveSession(_session('old'));

      var expired = 0;
      final manager = AuthSessionManager(storage, (_) async => null);
      addTearDown(manager.dispose);
      final sub = manager.events.listen((_) => expired++);
      addTearDown(sub.cancel);

      final result = await manager.refreshAccessToken();
      await Future<void>.delayed(Duration.zero);

      expect(result, isNull);
      expect(await storage.readSession(), isNull);
      expect(expired, 1);
    });
  });
}
