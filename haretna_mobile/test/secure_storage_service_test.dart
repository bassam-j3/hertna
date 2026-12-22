import 'package:flutter_test/flutter_test.dart';
import 'package:haretna_mobile/core/storage/secure_storage_service.dart';

import 'fakes/fake_repositories.dart';

void main() {
  group('SecureStorageService', () {
    test('clearSession removes tokens, cached user and legacy swap mapping',
        () async {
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
      store.values[SecureStorageService.legacyKeySwapPostMap] = '{"s1":"p1"}';

      expect(await storage.readSession(), isNotNull);

      await storage.clearSession();

      expect(await storage.readSession(), isNull);
      expect(await storage.getUserRaw(), isNull);
      expect(store.values, isEmpty);
    });

    test('purgeLegacyKeys removes only the legacy swap->post map', () async {
      final store = MemorySecureKeyValueStore();
      final storage = SecureStorageService.withStore(store);
      await storage.saveSession(
        const StoredSession(
          accessToken: 'access',
          refreshToken: 'refresh',
          sessionId: 'session',
        ),
      );
      store.values[SecureStorageService.legacyKeySwapPostMap] = '{"s1":"p1"}';

      await storage.purgeLegacyKeys();
      // Idempotent: a second run with nothing to delete is a no-op.
      await storage.purgeLegacyKeys();

      expect(
        store.values.containsKey(SecureStorageService.legacyKeySwapPostMap),
        isFalse,
      );
      expect(await storage.readSession(), isNotNull);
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
