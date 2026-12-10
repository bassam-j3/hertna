import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/storage/secure_storage_service.dart';

import 'fakes/fake_repositories.dart';

void main() {
  group('SecureStorageService', () {
    test('clearSession removes tokens, cached user and swap mapping', () async {
      final store = MemorySecureKeyValueStore();
      final storage = SecureStorageService.withStore(store);

      await storage.saveSession(
        const StoredSession(
          accessToken: 'access',
          refreshToken: 'refresh',
          sessionId: 'session',
        ),
      );
      await storage.saveUserRaw('{"id":"u1"}');
      await storage.saveSwapPostId('s1', 'p1');
      await storage.saveSwapPostId('s2', 'p2');

      expect(await storage.readSession(), isNotNull);
      expect(await storage.getSwapPostId('s1'), 'p1');

      await storage.clearSession();

      expect(await storage.readSession(), isNull);
      expect(await storage.getUserRaw(), isNull);
      expect(await storage.getSwapPostId('s1'), isNull);
      expect(await storage.getSwapPostId('s2'), isNull);
      expect(store.values, isEmpty);
    });

    test('incomplete session is not reported as a session', () async {
      final storage =
          SecureStorageService.withStore(MemorySecureKeyValueStore());
      await storage.saveSession(
        const StoredSession(
          accessToken: 'access',
          refreshToken: '',
          sessionId: 'session',
        ),
      );

      expect(await storage.readSession(), isNull);
    });
  });
}
